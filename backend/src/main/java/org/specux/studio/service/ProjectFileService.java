package org.specux.studio.service;

import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.specux.studio.api.DeleteFile;
import org.specux.studio.api.FileListResult;
import org.specux.studio.api.ProjectConflictException;
import org.specux.studio.api.SaveFile;
import org.specux.studio.api.SaveFilesRequest;
import org.specux.studio.api.SaveFilesResult;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.yaml.snakeyaml.DumperOptions;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

@Service
public class ProjectFileService {
    private static final int MAX_FILES_PER_SAVE = 100;
    private static final String MATERIAL_EXTENSION = ".stml";

    private final Path projectRoot;

    public ProjectFileService(@Value("${specux.project-root}") String projectRoot) {
        this.projectRoot = Path.of(projectRoot).toAbsolutePath().normalize();
    }

    public FileListResult listFiles() throws IOException {
        Path root = requireProjectRoot();
        List<String> files;
        try (var paths = Files.walk(root)) {
            files = paths
                    .filter(path -> !path.equals(root))
                    .filter(path -> !containsHiddenSegment(root.relativize(path)))
                    .filter(path -> Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS))
                    .map(path -> toProjectPath(root.relativize(path)))
                    .sorted()
                    .toList();
        }
        Map<String, String> hashes = new LinkedHashMap<>();
        for (String file : files) {
            hashes.put(file, hash(Files.readAllBytes(resolveExistingFile(file))));
        }
        return new FileListResult(files, hashes);
    }

    public byte[] readFile(String relativePath) throws IOException {
        return Files.readAllBytes(resolveExistingFile(relativePath));
    }

    public String deleteWorkflow(String relativePath) throws IOException {
        if (!isWorkflowPath(relativePath)) {
            throw badRequest("Only Screen workflow Mermaid files can be deleted.");
        }
        Path target = resolveExistingFile(relativePath);
        Files.delete(target);
        return relativePath;
    }

    public Map<?, ?> parseYaml(String source) {
        if (source == null) {
            throw badRequest("YAML source must be text.");
        }
        try {
            Object value = new Yaml(new SafeConstructor(new LoaderOptions())).load(source);
            if (!(value instanceof Map<?, ?> mapping)) {
                throw badRequest("YAML source must contain a mapping.");
            }
            return mapping;
        } catch (ResponseStatusException error) {
            throw error;
        } catch (RuntimeException error) {
            throw badRequest("Invalid YAML: " + error.getMessage());
        }
    }

    public String stringifyYaml(Object data) {
        if (!(data instanceof Map<?, ?>)) {
            throw badRequest("YAML stringify request must contain a mapping of data.");
        }
        DumperOptions options = new DumperOptions();
        options.setDefaultFlowStyle(DumperOptions.FlowStyle.BLOCK);
        options.setPrettyFlow(true);
        return new Yaml(options).dump(data);
    }

    public SaveFilesResult saveFiles(SaveFilesRequest request) throws IOException {
        if (request == null) {
            throw badRequest("Save request must be a JSON object.");
        }
        List<SaveFile> files = request.files() == null ? List.of() : request.files();
        List<DeleteFile> deletes = request.deletes() == null ? List.of() : request.deletes();
        if (files.isEmpty() && deletes.isEmpty() ||
                files.size() + deletes.size() > MAX_FILES_PER_SAVE) {
            throw badRequest("Save requests must contain between 1 and 100 file operations.");
        }

        List<PreparedFile> prepared = new ArrayList<>();
        List<PreparedDelete> preparedDeletes = new ArrayList<>();
        Map<String, String> expectedVersions = new LinkedHashMap<>();
        var seen = new java.util.HashSet<String>();
        for (SaveFile file : files) {
            if (file == null || !seen.add(file.path())) {
                throw badRequest("Each save entry must specify a unique project file path.");
            }
            Path target = resolveSaveTarget(file.path(), Boolean.TRUE.equals(file.create()));
            String content = prepareContent(file);
            validateExpectedHash(file.expectedHash(), Boolean.TRUE.equals(file.create()));
            prepared.add(new PreparedFile(file.path(), target, content, Boolean.TRUE.equals(file.create()), file.expectedHash()));
            if (file.expectedHash() != null || Boolean.TRUE.equals(file.create())) {
                expectedVersions.put(file.path(), file.expectedHash());
            }
        }
        for (DeleteFile deletion : deletes) {
            if (deletion == null || !isDeletableFilePath(deletion.path()) ||
                    !seen.add(deletion.path()) || !isSha256(deletion.expectedHash())) {
                throw badRequest("Delete entries require a unique editor-owned file path and expectedHash.");
            }
            preparedDeletes.add(new PreparedDelete(
                    deletion.path(),
                    resolveExistingFile(deletion.path()),
                    deletion.expectedHash()));
            expectedVersions.put(deletion.path(), deletion.expectedHash());
        }

        List<org.specux.studio.api.FileVersionConflict> conflicts = findConflicts(prepared, preparedDeletes);
        if (!conflicts.isEmpty()) {
            throw new ProjectConflictException(
                    "Project files changed on disk; review the external changes before saving.",
                    conflicts);
        }

        List<StagedFile> staged = new ArrayList<>();
        List<Path> createdTargets = new ArrayList<>();
        Map<Path, Path> backups = new LinkedHashMap<>();
        Throwable operationFailure = null;
        try {
            for (PreparedFile file : prepared) {
                Path temporary = file.target().resolveSibling(
                        "." + file.target().getFileName() + "." + UUID.randomUUID() + ".tmp");
                Files.writeString(
                        temporary,
                        file.content(),
                        StandardOpenOption.CREATE_NEW,
                        StandardOpenOption.WRITE);
                staged.add(new StagedFile(file, temporary));
            }
            for (PreparedFile file : prepared) {
                if (!file.create()) backup(file.target(), backups);
            }
            for (PreparedDelete deletion : preparedDeletes) {
                backup(deletion.target(), backups);
            }
            for (StagedFile stagedFile : staged) {
                PreparedFile file = stagedFile.file();
                if (file.create()) {
                    try {
                        Files.move(stagedFile.temporary(), file.target());
                    } catch (FileAlreadyExistsException error) {
                        throw new ResponseStatusException(
                                HttpStatus.CONFLICT,
                                "Project file \"" + file.path() + "\" already exists.",
                                error);
                    }
                    createdTargets.add(file.target());
                } else {
                    atomicReplace(stagedFile.temporary(), file.target());
                }
            }
            for (PreparedDelete deletion : preparedDeletes) {
                Files.delete(deletion.target());
            }
        } catch (IOException | RuntimeException error) {
            operationFailure = error;
            rollback(createdTargets, backups, error);
            throw error;
        } finally {
            try {
                cleanupTemps(staged, backups.values());
            } catch (IOException cleanupError) {
                if (operationFailure != null) {
                    operationFailure.addSuppressed(cleanupError);
                } else {
                    throw cleanupError;
                }
            }
        }

        Map<String, String> hashes = new LinkedHashMap<>();
        if (!expectedVersions.isEmpty()) {
            for (PreparedFile file : prepared) {
                hashes.put(file.path(), hash(file.content().getBytes(java.nio.charset.StandardCharsets.UTF_8)));
            }
        }
        return new SaveFilesResult(
                prepared.stream().map(PreparedFile::path).toList(),
                preparedDeletes.stream().map(PreparedDelete::path).toList(),
                hashes);
    }

    private String prepareContent(SaveFile file) {
        String path = file.path();
        validateFilePath(path);
        String extension = extension(path);
        if (extension.equals(MATERIAL_EXTENSION) && !path.matches("materials/[a-z][a-z0-9-]*\\.stml")) {
            throw badRequest("STML saves are only allowed as named files inside materials/.");
        }
        if (extension.equals(".mmd") && !isWorkflowPath(path)) {
            throw badRequest("Workflow Mermaid saves must use a Screen workflow path.");
        }
        if (extension.equals(".md") && !isSpecPath(path)) {
            throw badRequest("Markdown saves must use a supported behavior spec path.");
        }
        if (!List.of(".yml", ".yaml", MATERIAL_EXTENSION, ".md", ".mmd").contains(extension)) {
            throw badRequest("The editor can only save project YAML, STML, behavior spec Markdown, and Screen workflow Mermaid files.");
        }

        if (extension.equals(".md") || extension.equals(".mmd") || extension.equals(MATERIAL_EXTENSION)) {
            if (file.content() == null || file.data() != null) {
                throw badRequest("Text file save entries must contain text content.");
            }
            if (extension.equals(MATERIAL_EXTENSION)) {
                validateMaterialText(path, file.content());
            }
            return file.content();
        }
        if (file.content() != null && file.data() == null) {
            parseYaml(file.content());
            return file.content();
        }
        if (file.data() == null || file.content() != null) {
            throw badRequest("YAML save entries must contain a mapping of data.");
        }
        return stringifyYaml(file.data());
    }

    private void validateMaterialText(String path, String content) {
        String[] parts = content.split("(?m)^---\\s*$", 3);
        if (parts.length != 3 || !parts[0].isBlank()) {
            throw badRequest(path + ": Material files require YAML front matter followed by markup.");
        }
        Map<?, ?> header = parseYaml(parts[1]);
        String expectedId = Path.of(path).getFileName().toString().replace(MATERIAL_EXTENSION, "");
        if (!expectedId.equals(header.get("id"))) {
            throw badRequest(path + ": front matter id must match the Material file name.");
        }
    }

    private List<org.specux.studio.api.FileVersionConflict> findConflicts(
            List<PreparedFile> files,
            List<PreparedDelete> deletes) throws IOException {
        List<org.specux.studio.api.FileVersionConflict> conflicts = new ArrayList<>();
        for (PreparedFile file : files) {
            String diskContent = null;
            String currentHash = null;
            if (Files.exists(file.target(), LinkOption.NOFOLLOW_LINKS)) {
                byte[] diskBytes = Files.readAllBytes(resolveExistingFile(file.path()));
                diskContent = new String(diskBytes, java.nio.charset.StandardCharsets.UTF_8);
                currentHash = hash(diskBytes);
            }
            if (file.create() && currentHash != null ||
                    file.expectedHash() != null && !file.expectedHash().equalsIgnoreCase(currentHash)) {
                conflicts.add(new org.specux.studio.api.FileVersionConflict(
                        file.path(), file.expectedHash(), diskContent, currentHash));
            }
        }
        for (PreparedDelete deletion : deletes) {
            byte[] diskBytes = Files.readAllBytes(resolveExistingFile(deletion.path()));
            String currentHash = hash(diskBytes);
            if (!deletion.expectedHash().equalsIgnoreCase(currentHash)) {
                conflicts.add(new org.specux.studio.api.FileVersionConflict(
                        deletion.path(),
                        deletion.expectedHash(),
                        new String(diskBytes, java.nio.charset.StandardCharsets.UTF_8),
                        currentHash));
            }
        }
        return conflicts;
    }

    private Path resolveSaveTarget(String relativePath, boolean create) throws IOException {
        validateFilePath(relativePath);
        Path root = requireProjectRoot();
        Path target = root.resolve(relativePath.replace("/", java.io.File.separator)).normalize();
        if (!target.startsWith(root)) {
            throw badRequest("Save path is outside the configured project.");
        }
        Path parent = target.getParent();
        createSafeDirectories(root, parent);
        if (Files.exists(target, LinkOption.NOFOLLOW_LINKS)) {
            if (create) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Project file already exists.");
            }
            return resolveExistingFile(relativePath);
        }
        if (!create) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Project file does not exist.");
        }
        return target;
    }

    private Path resolveExistingFile(String relativePath) throws IOException {
        validateFilePath(relativePath);
        Path root = requireProjectRoot();
        Path target = root.resolve(relativePath.replace("/", java.io.File.separator)).normalize();
        if (!target.startsWith(root)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Project path is outside the configured root.");
        }
        Path cursor = root;
        for (Path segment : root.relativize(target)) {
            cursor = cursor.resolve(segment);
            if (Files.isSymbolicLink(cursor)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Project paths cannot traverse symbolic links.");
            }
        }
        if (!Files.isRegularFile(target, LinkOption.NOFOLLOW_LINKS)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Project file does not exist.");
        }
        return target;
    }

    private void createSafeDirectories(Path root, Path targetDirectory) throws IOException {
        Path current = root;
        for (Path segment : root.relativize(targetDirectory)) {
            current = current.resolve(segment);
            if (Files.exists(current, LinkOption.NOFOLLOW_LINKS)) {
                if (Files.isSymbolicLink(current) || !Files.isDirectory(current, LinkOption.NOFOLLOW_LINKS)) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Project directories must remain inside the configured root.");
                }
            } else {
                Files.createDirectory(current);
            }
        }
    }

    private Path requireProjectRoot() throws IOException {
        Path realRoot = projectRoot.toRealPath();
        if (!Files.isDirectory(realRoot)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Configured project root is not a directory.");
        }
        return realRoot;
    }

    private void validateFilePath(String path) {
        if (path == null || path.isBlank() || path.startsWith("/") || path.contains("\\") ||
                path.contains("\0") || path.contains(":") ||
                containsHiddenSegment(Path.of(path)) ||
                List.of(path.split("/", -1)).stream().anyMatch(segment ->
                        segment.isEmpty() || segment.equals(".") || segment.equals(".."))) {
            throw badRequest("Project paths must be normal visible relative paths.");
        }
    }

    private boolean isDeletableFilePath(String path) {
        return path != null && (path.matches("screens/[a-z][a-z0-9-]*/screen\\.yml") ||
                path.matches("materials/[a-z][a-z0-9-]*\\.stml") ||
                isSpecPath(path) || isWorkflowPath(path));
    }

    private boolean isSpecPath(String path) {
        return path != null && (path.matches("specs/[a-z][a-z0-9-]*\\.md") ||
                path.matches("screens/[a-z][a-z0-9-]*/specs/(?:screen|element-[a-z][a-z0-9-]*)\\.md"));
    }

    private boolean isWorkflowPath(String path) {
        return path != null && path.matches("screens/[a-z][a-z0-9-]*/workflows/[a-z][a-z0-9-]*\\.mmd");
    }

    private void validateExpectedHash(String hash, boolean create) {
        if (hash != null && !isSha256(hash)) {
            throw badRequest("Save entry expectedHash must be a SHA-256 hash or null.");
        }
        if (create && hash != null) {
            throw badRequest("New files cannot specify an expected file hash.");
        }
    }

    private boolean isSha256(String value) {
        return value != null && value.matches("(?i)[a-f0-9]{64}");
    }

    private boolean containsHiddenSegment(Path relativePath) {
        for (Path segment : relativePath) {
            if (segment.toString().startsWith(".")) return true;
        }
        return false;
    }

    private String toProjectPath(Path relativePath) {
        return relativePath.toString().replace(java.io.File.separatorChar, '/');
    }

    private String extension(String path) {
        int dot = path.lastIndexOf('.');
        return dot < 0 ? "" : path.substring(dot).toLowerCase();
    }

    private String hash(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 is required by the Java runtime.", error);
        }
    }

    private void atomicReplace(Path source, Path target) throws IOException {
        try {
            Files.move(source, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (AtomicMoveNotSupportedException error) {
            Files.move(source, target, StandardCopyOption.REPLACE_EXISTING);
        }
    }

    private void backup(Path target, Map<Path, Path> backups) throws IOException {
        Path backup = target.resolveSibling("." + target.getFileName() + "." + UUID.randomUUID() + ".bak");
        Files.copy(target, backup, StandardCopyOption.COPY_ATTRIBUTES);
        backups.put(target, backup);
    }

    private void rollback(
            List<Path> createdTargets,
            Map<Path, Path> backups,
            Exception failure) {
        for (Path target : createdTargets) {
            try {
                Files.deleteIfExists(target);
            } catch (IOException rollbackError) {
                failure.addSuppressed(rollbackError);
            }
        }
        for (Map.Entry<Path, Path> backup : backups.entrySet()) {
            try {
                atomicReplace(backup.getValue(), backup.getKey());
            } catch (IOException rollbackError) {
                failure.addSuppressed(rollbackError);
            }
        }
    }

    private void cleanupTemps(List<StagedFile> staged, java.util.Collection<Path> backups) throws IOException {
        IOException cleanupFailure = null;
        for (StagedFile file : staged) {
            try {
                Files.deleteIfExists(file.temporary());
            } catch (IOException error) {
                cleanupFailure = combine(cleanupFailure, error);
            }
        }
        for (Path backup : backups) {
            try {
                Files.deleteIfExists(backup);
            } catch (IOException error) {
                cleanupFailure = combine(cleanupFailure, error);
            }
        }
        if (cleanupFailure != null) throw cleanupFailure;
    }

    private IOException combine(IOException first, IOException next) {
        if (first == null) return next;
        first.addSuppressed(next);
        return first;
    }

    private ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private record PreparedFile(String path, Path target, String content, boolean create, String expectedHash) {}
    private record PreparedDelete(String path, Path target, String expectedHash) {}
    private record StagedFile(PreparedFile file, Path temporary) {}
}
