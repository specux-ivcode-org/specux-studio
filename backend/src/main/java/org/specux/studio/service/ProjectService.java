package org.specux.studio.service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.specux.studio.api.ProjectConflictException;
import org.specux.studio.api.ProjectInfo;
import org.specux.studio.api.ProjectInitialization;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

@Service
public class ProjectService {
    private static final String MANIFEST = "project.yml";

    private final Path projectRoot;
    private final String formatVersion;

    public ProjectService(
            @Value("${specux.project-root}") String projectRoot,
            @Value("${specux.format-version}") String formatVersion) {
        this.projectRoot = Path.of(projectRoot).toAbsolutePath().normalize();
        this.formatVersion = formatVersion;
    }

    public ProjectInfo getProject() throws IOException {
        Path manifest = projectRoot.resolve(MANIFEST);
        if (!Files.isRegularFile(manifest)) {
            return new ProjectInfo(false, null, null, null, List.of());
        }

        Map<?, ?> data = readManifest(manifest);
        return new ProjectInfo(
                true,
                stringValue(data.get("name")),
                stringValue(data.get("description")),
                stringValue(data.get("specux")),
                screenIds(data.get("screens")));
    }

    public ProjectInitialization initialize() throws IOException {
        Map<String, String> files = starterFiles();
        List<String> conflicts = files.keySet().stream()
                .filter(relativePath -> Files.exists(projectRoot.resolve(relativePath)))
                .toList();
        if (!conflicts.isEmpty()) {
            throw new ProjectConflictException(conflicts);
        }

        Files.createDirectories(projectRoot);
        List<Path> created = new ArrayList<>();
        try {
            for (Map.Entry<String, String> entry : files.entrySet()) {
                Path target = projectRoot.resolve(entry.getKey()).normalize();
                if (!target.startsWith(projectRoot)) {
                    throw new IOException("Starter file resolves outside the configured project.");
                }
                Files.createDirectories(target.getParent());
                Files.writeString(
                        target,
                        entry.getValue(),
                        StandardOpenOption.CREATE_NEW,
                        StandardOpenOption.WRITE);
                created.add(target);
            }
        } catch (IOException error) {
            IOException cleanupError = removeCreatedFiles(created);
            if (cleanupError != null) {
                error.addSuppressed(cleanupError);
            }
            throw error;
        }
        return new ProjectInitialization("created", List.copyOf(files.keySet()));
    }

    private Map<?, ?> readManifest(Path manifest) throws IOException {
        LoaderOptions options = new LoaderOptions();
        options.setMaxAliasesForCollections(20);
        Object loaded = new Yaml(new SafeConstructor(options)).load(Files.readString(manifest));
        if (!(loaded instanceof Map<?, ?> data)) {
            throw new IOException("project.yml must contain a YAML mapping.");
        }
        return data;
    }

    private List<String> screenIds(Object value) {
        if (!(value instanceof List<?> screens)) {
            return List.of();
        }
        return screens.stream()
                .filter(Map.class::isInstance)
                .map(Map.class::cast)
                .map(screen -> stringValue(screen.get("id")))
                .filter(id -> id != null && !id.isBlank())
                .toList();
    }

    private String stringValue(Object value) {
        return value instanceof String text ? text : null;
    }

    private Map<String, String> starterFiles() {
        Map<String, String> files = new LinkedHashMap<>();
        files.put("project.yml", """
                name: SpecUX Project
                specux: %s
                screens:
                  - id: home
                    file: screens/home/screen.yml
                theme: theme.yml
                """.formatted(formatVersion));
        files.put("screens/home/screen.yml", """
                name: Home
                description: Starter Screen for the SpecUX project.
                layers:
                  - id: base
                    name: Base
                materials:
                  - id: welcome
                    src: materials/label.stml
                    attributes:
                      text: Welcome to SpecUX
                    position:
                      x: 48
                      y: 48
                    size:
                      width: 360
                      height: 56
                    rotation: 0
                    layer: base
                  - id: get-started
                    src: materials/button.stml
                    attributes:
                      text: Get started
                    position:
                      x: 48
                      y: 128
                    size:
                      width: 160
                      height: 48
                    rotation: 0
                    layer: base
                """);
        files.put("materials/label.stml", """
                ---
                id: label
                name: Label
                type: label
                attributes:
                  text:
                    type: string
                    default: Label
                    overridable: true
                ---
                <div class="material-visual material-visual-label">${attributes.text}</div>
                """);
        files.put("materials/button.stml", """
                ---
                id: button
                name: Button
                type: button
                attributes:
                  text:
                    type: string
                    default: Button
                    overridable: true
                ---
                <div class="material-visual material-visual-button">${attributes.text}</div>
                """);
        files.put("theme.yml", """
                tokens:
                  primary: "#4569e8"
                  ink: "#1e293b"
                  background: "#f3f6fa"
                """);
        return files;
    }

    private IOException removeCreatedFiles(List<Path> created) {
        IOException firstError = null;
        for (int index = created.size() - 1; index >= 0; index--) {
            try {
                Files.deleteIfExists(created.get(index));
            } catch (IOException error) {
                if (firstError == null) {
                    firstError = error;
                } else {
                    firstError.addSuppressed(error);
                }
            }
        }
        return firstError;
    }
}
