package org.specux.studio.service;

import java.io.IOException;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.specux.studio.api.ValidationFinding;
import org.specux.studio.api.ValidationResult;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;
import org.yaml.snakeyaml.error.MarkedYAMLException;

@Service
public class ProjectValidationService {
    private static final String SUPPORTED_VERSION = "0.1.0-SNAPSHOT";
    private static final Pattern ID = Pattern.compile("[a-z][a-z0-9-]*");
    private static final Pattern MATERIAL_ATTRIBUTE = Pattern.compile("\\$\\{attributes\\.([a-zA-Z_][a-zA-Z0-9_-]*)}");
    private static final List<String> MATERIAL_TYPES = List.of(
            "label", "button", "surface", "avatar", "navigation-item",
            "text-field", "progress", "divider", "checkbox");
    private static final Set<String> THEME_MODES = Set.of("light", "dark");
    private static final Set<String> PLACEMENT_PROPERTIES = Set.of(
            "id", "src", "attributes", "position", "size", "rotation", "scale",
            "affine", "visible", "visibility", "note", "layer");
    private static final Set<String> GROUP_PROPERTIES = Set.of(
            "id", "type", "children", "position", "size", "rotation", "scale",
            "affine", "visible", "visibility", "note", "layer");
    private static final Set<String> STATE_OVERRIDE_PROPERTIES = Set.of(
            "visible", "attributes", "position", "size", "rotation", "scale", "affine");
    private static final Pattern FRONT_MATTER = Pattern.compile(
            "\\A---[ \\t]*\\r?\\n([\\s\\S]*?)\\r?\\n---[ \\t]*(?:\\r?\\n|\\z)");
    private static final Pattern HTML_TAG = Pattern.compile("</?([a-z][\\w:-]*)\\b[^>]*>", Pattern.CASE_INSENSITIVE);
    private static final Pattern RESOURCE_ATTRIBUTE = Pattern.compile(
            "(?:^|\\s)(?:src|href)\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s\"'=<>`]+))",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern CSS_URL = Pattern.compile(
            "url\\(\\s*(?:\"([^\"]*)\"|'([^']*)'|([^)]*))\\s*\\)", Pattern.CASE_INSENSITIVE);
    private static final Set<String> VOID_ELEMENTS = Set.of(
            "area", "base", "br", "col", "embed", "hr", "img", "input", "link",
            "meta", "param", "source", "track", "wbr");

    private final Path projectRoot;

    public ProjectValidationService(@Value("${specux.project-root}") String projectRoot) {
        this.projectRoot = Path.of(projectRoot).toAbsolutePath().normalize();
    }

    public ValidationResult validate() {
        List<ValidationFinding> findings = new ArrayList<>();
        Map<?, ?> manifest = readYaml("project.yml", findings);
        if (manifest == null) {
            return result(findings);
        }
        validateProjectManifest(manifest, findings);
        List<SpecSource> specs = new ArrayList<>();
        Map<String, ScreenLinkTarget> screenTargets = new LinkedHashMap<>();
        if (manifest.get("spec") instanceof String specPath) {
            SpecSource projectSpec = validateProjectSpec(specPath, findings);
            if (projectSpec != null) specs.add(projectSpec);
        }
        Map<String, Map<?, ?>> materials = loadMaterials(findings);
        validateProjectScreens(manifest.get("screens"), materials, screenTargets, specs, findings);
        validateTheme(manifest.get("theme"), findings);
        for (SpecSource spec : specs) validateScreenSpecLinks(spec, screenTargets, findings);
        return result(findings);
    }

    private void validateProjectManifest(Map<?, ?> manifest, List<ValidationFinding> findings) {
        validateAllowedKeys(manifest, "project.yml",
                Set.of("name", "description", "specux", "screens", "theme", "spec", "workflows", "material-previews"),
                findings);
        if (manifest.containsKey("name") && !(manifest.get("name") instanceof String)) {
            add(findings, "project.yml", "name must be a string.");
        }
        if (manifest.containsKey("description") && !(manifest.get("description") instanceof String)) {
            add(findings, "project.yml", "description must be a string.");
        }
        if (!SUPPORTED_VERSION.equals(manifest.get("specux"))) {
            add(findings, "project.yml", "specux must specify supported format version " + SUPPORTED_VERSION + ".");
        }
        if (manifest.containsKey("workflows")) {
            add(findings, "project.yml", "workflows are no longer supported; use project.spec or a Screen behavior spec.");
        }
        if (!(manifest.get("screens") instanceof List<?>)) {
            add(findings, "project.yml", "screens must be a list.");
        }
        if (manifest.containsKey("spec") && !(manifest.get("spec") instanceof String)) {
            add(findings, "project.yml", "Project behavior spec path is invalid.");
        }
    }

    private void validateProjectScreens(Object screensValue, Map<String, Map<?, ?>> materials,
            Map<String, ScreenLinkTarget> screenTargets, List<SpecSource> allSpecs,
            List<ValidationFinding> findings) {
        if (!(screensValue instanceof List<?> screens)) return;
        Set<String> screenIds = new HashSet<>();
        Set<String> screenFiles = new HashSet<>();
        for (int index = 0; index < screens.size(); index++) {
            Object value = screens.get(index);
            if (!(value instanceof Map<?, ?> entry)) {
                add(findings, "project.yml", "screens[" + index + "] must be a mapping.");
                continue;
            }
            validateAllowedKeys(entry, "project.yml screens[" + index + "]", Set.of("id", "file"), findings);
            String id = string(entry.get("id"));
            String file = string(entry.get("file"));
            if (id == null || !ID.matcher(id).matches()) {
                add(findings, "project.yml", "screens[" + index + "] id must use lowercase letters, numbers, and hyphens.");
                continue;
            }
            if (!screenIds.add(id)) add(findings, "project.yml", "screens defines id \"" + id + "\" more than once.");
            String expectedPath = "screens/" + id + "/screen.yml";
            if (!expectedPath.equals(file)) {
                add(findings, "project.yml", "Screen \"" + id + "\" file must be \"" + expectedPath + "\".");
                continue;
            }
            if (!screenFiles.add(file)) {
                add(findings, "project.yml", "screens references \"" + file + "\" more than once.");
                continue;
            }
            Map<?, ?> screen = readYaml(file, findings);
            if (screen != null) validateScreen(id, file, screen, materials, screenTargets, allSpecs, findings);
        }
    }

    private void validateScreen(String id, String path, Map<?, ?> screen,
            Map<String, Map<?, ?>> materials, Map<String, ScreenLinkTarget> screenTargets,
            List<SpecSource> allSpecs, List<ValidationFinding> findings) {
        if (!(screen.get("name") instanceof String)) add(findings, path, "name must be a string.");
        if (!(screen.get("description") instanceof String)) add(findings, path, "description must be a string.");
        if (screen.containsKey("note") && !(screen.get("note") instanceof String)) add(findings, path, "note must be a string.");
        if (screen.containsKey("elements")) add(findings, path, "Screen elements are no longer supported; use materials.");
        Set<String> layerIds = validateScreenLayers(path, screen.get("layers"), screen.containsKey("layers"), findings);
        List<Map<?, ?>> states = validatePreviewStates(path, screen.get("preview-states"),
                screen.containsKey("preview-states"), findings);
        Set<String> stateIds = new HashSet<>();
        states.forEach(state -> stateIds.add(string(state.get("id"))));
        List<SpecSource> linkedSpecs = new ArrayList<>();
        if (screen.containsKey("spec") && !(screen.get("spec") instanceof String)) {
            add(findings, path, "Screen behavior spec path is invalid.");
        } else if (screen.get("spec") instanceof String specPath) {
            String expected = "screens/" + id + "/specs/screen.md";
            if (!expected.equals(specPath)) {
                add(findings, path, "Screen behavior specs must be saved as \"" + expected + "\".");
            } else {
                String source = validateAndLoadSpec(specPath, findings);
                if (source != null) linkedSpecs.add(new SpecSource(specPath, source));
            }
        }
        Set<String> placementPaths = new HashSet<>();
        if (screen.get("materials") instanceof List<?> placements) {
            Set<String> placementIds = new HashSet<>();
            Map<String, Map<?, ?>> placementsById = new LinkedHashMap<>();
            for (int index = 0; index < placements.size(); index++) {
                validatePlacement(path, placements.get(index), "materials[" + index + "]",
                        null, false, layerIds, stateIds, materials, placementIds, placementsById, findings);
            }
            collectPlacementPaths(placements, "", placementPaths);
            validateStateOverrides(path, states, layerIds, placementsById, materials, findings);
        } else {
            add(findings, path, "Screen \"" + id + "\" materials must be a list.");
        }
        screenTargets.putIfAbsent(id, new ScreenLinkTarget(new HashSet<>(stateIds), placementPaths));
        validateElementSpecs(id, linkedSpecs, findings);
        allSpecs.addAll(linkedSpecs);
        validateScreenSpecStates(path, states, linkedSpecs, findings);
    }

    private void validateElementSpecs(String screenId, List<SpecSource> linkedSpecs,
            List<ValidationFinding> findings) {
        Path directory = projectRoot.resolve("screens").resolve(screenId).resolve("specs");
        if (!Files.exists(directory, LinkOption.NOFOLLOW_LINKS)) return;
        if (Files.isSymbolicLink(directory) || !Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS)) {
            add(findings, "screens/" + screenId + "/specs", "Element specs path must be a regular project directory.");
            return;
        }
        Set<String> elementIds = new HashSet<>();
        try (DirectoryStream<Path> entries = Files.newDirectoryStream(directory, "element-*.md")) {
            for (Path entry : entries) {
                String path = "screens/" + screenId + "/specs/" + entry.getFileName();
                Matcher identity = Pattern.compile("^element-([a-z][a-z0-9-]*)\\.md$").matcher(entry.getFileName().toString());
                if (!identity.matches()) {
                    add(findings, path, "Element behavior spec filename is invalid.");
                    continue;
                }
                String elementId = identity.group(1);
                if (!elementIds.add(elementId)) add(findings, path, "Element \"" + elementId + "\" has more than one behavior spec.");
                String source = validateAndLoadSpec(path, findings);
                if (source == null) continue;
                SpecSource spec = new SpecSource(path, source);
                linkedSpecs.add(spec);
                if (!hasSpecPlacementReference(source, screenId, elementId)) {
                    add(findings, path, "must include a SpecUX Screen link to its Element \"" + elementId + "\".");
                }
            }
        } catch (IOException error) {
            add(findings, "screens/" + screenId + "/specs", error.getMessage());
        }
    }

    private boolean hasSpecPlacementReference(String source, String screenId, String elementId) {
        Matcher links = Pattern.compile("\\[[^\\]]*\\]\\((specux://screen/[^)\\s]+)").matcher(source);
        while (links.find()) {
            try {
                java.net.URI uri = java.net.URI.create(links.group(1));
                String[] path = uri.getPath().split("/");
                String placement = queryParameter(uri.getRawQuery(), "placement");
                if (path.length == 3 && screenId.equals(path[1]) &&
                        "screen.yml".equals(path[2]) && elementId.equals(placement)) return true;
            } catch (RuntimeException ignored) {
                // The detailed malformed-link finding is reported by validateScreenSpecLinks.
            }
        }
        return false;
    }

    private void validateScreenSpecLinks(SpecSource spec, Map<String, ScreenLinkTarget> screenTargets,
            List<ValidationFinding> findings) {
        Matcher links = Pattern.compile("\\[[^\\]]*\\]\\((specux://screen/[^)\\s]+)").matcher(spec.source());
        while (links.find()) {
            String url = links.group(1);
            int offset = links.start(1);
            try {
                java.net.URI uri = java.net.URI.create(url);
                String[] segments = uri.getPath().split("/");
                if (segments.length > 2 && !"screen.yml".equals(segments[2])) continue;
                if (!"screen".equals(uri.getHost()) || segments.length != 3 ||
                        !ID.matcher(segments[1]).matches() || !"screen.yml".equals(segments[2]) ||
                        uri.getUserInfo() != null || uri.getPort() != -1 || uri.getFragment() != null) {
                    addAtOffset(findings, spec.path(), "invalid Screen link \"" + url + "\".",
                            spec.source(), offset, 0);
                    continue;
                }
                ScreenLinkTarget target = screenTargets.get(segments[1]);
                if (target == null) {
                    addAtOffset(findings, spec.path(),
                            "Screen \"" + segments[1] + "\" is not available.",
                            spec.source(), offset, 0);
                    continue;
                }
                Map<String, String> query = parseSpecQuery(uri.getRawQuery());
                if (query == null) {
                    addAtOffset(findings, spec.path(),
                            "Screen links support one placement and one state parameter: \"" + url + "\".",
                            spec.source(), offset, 0);
                    continue;
                }
                String stateId = query.getOrDefault("state", "default");
                String placementId = query.get("placement");
                if (!ID.matcher(stateId).matches() ||
                        placementId != null && !placementId.matches("[a-z][a-z0-9-]*(?:\\.[a-z][a-z0-9-]*)*")) {
                    addAtOffset(findings, spec.path(), "invalid placement or state in Screen link \"" + url + "\".",
                            spec.source(), offset, 0);
                } else {
                    if (!target.stateIds().contains(stateId)) {
                        addAtOffset(findings, spec.path(),
                                "Screen State \"" + stateId + "\" is not available on Screen \"" + segments[1] + "\".",
                                spec.source(), offset, 0);
                    }
                    if (placementId != null && !target.placementPaths().contains(placementId)) {
                        addAtOffset(findings, spec.path(),
                                "placement \"" + placementId + "\" is not available on Screen \"" + segments[1] + "\".",
                                spec.source(), offset, 0);
                    }
                }
            } catch (RuntimeException error) {
                addAtOffset(findings, spec.path(), "invalid Screen link \"" + url + "\".",
                        spec.source(), offset, 0);
            }
        }
    }

    private Map<String, String> parseSpecQuery(String rawQuery) {
        Map<String, String> parameters = new LinkedHashMap<>();
        if (rawQuery == null || rawQuery.isEmpty()) return parameters;
        try {
            for (String part : rawQuery.split("&")) {
                String[] pair = part.split("=", 2);
                String key = java.net.URLDecoder.decode(pair[0], java.nio.charset.StandardCharsets.UTF_8);
                String value = java.net.URLDecoder.decode(pair.length == 1 ? "" : pair[1],
                        java.nio.charset.StandardCharsets.UTF_8);
                if (!Set.of("placement", "state").contains(key) || parameters.containsKey(key)) return null;
                parameters.put(key, value);
            }
        } catch (IllegalArgumentException error) {
            return null;
        }
        return parameters;
    }

    private String queryParameter(String query, String name) {
        Map<String, String> parameters = parseSpecQuery(query);
        return parameters == null ? null : parameters.get(name);
    }

    private void collectPlacementPaths(List<?> placements, String parent, Set<String> paths) {
        for (Object value : placements) {
            if (!(value instanceof Map<?, ?> placement) || !(placement.get("id") instanceof String id)) continue;
            String path = parent.isEmpty() ? id : parent + "." + id;
            paths.add(id);
            paths.add(path);
            if ("group".equals(placement.get("type")) && placement.get("children") instanceof List<?> children) {
                collectPlacementPaths(children, path, paths);
            }
        }
    }

    private void validateScreenSpecStates(String path, List<Map<?, ?>> states, List<SpecSource> specs,
            List<ValidationFinding> findings) {
        Set<String> shown = new HashSet<>();
        for (SpecSource spec : specs) {
            String[] lines = spec.source().replace("\r\n", "\n").replace("\r", "\n").split("\n", -1);
            boolean inScenario = false;
            boolean thenSeen = false;
            int lineOffset = 0;
            for (String line : lines) {
                if (line.matches("#### Scenario:\\s+\\S.*")) {
                    inScenario = true;
                    thenSeen = false;
                } else if (line.matches("(?:##\\s|###\\s).*")) {
                    inScenario = false;
                }
                if (line.matches("\\s*-\\s+\\*\\*THEN\\*\\*\\s+\\S.*")) thenSeen = true;
                if (line.contains("**SHOW**")) {
                    Matcher show = Pattern.compile("^\\s*-\\s+\\*\\*SHOW\\*\\*\\s+([a-z][a-z0-9-]*)\\s*$").matcher(line);
                    int offset = lineOffset + Math.max(0, line.indexOf("**SHOW**"));
                    if (!show.matches()) {
                        addAtOffset(findings, spec.path(),
                                "SHOW steps must use the form \"- **SHOW** <state-id>\".",
                                spec.source(), offset, 0);
                    } else if (!inScenario || !thenSeen) {
                        addAtOffset(findings, spec.path(),
                                "SHOW steps must appear in a scenario after its THEN step.",
                                spec.source(), offset, 0);
                    } else {
                        shown.add(show.group(1));
                    }
                }
                lineOffset += line.length() + 1;
            }
        }
        Set<String> validStates = new HashSet<>();
        for (Map<?, ?> state : states) {
            String id = string(state.get("id"));
            if (id != null) validStates.add(id);
        }
        for (String stateId : shown) {
            if (!validStates.contains(stateId)) {
                add(findings, path, "linked spec references unknown Screen State \"" + stateId + "\".");
            }
        }
        List<String> missing = states.stream()
                .map(state -> string(state.get("id")))
                .filter(id -> id != null && !"default".equals(id) && !shown.contains(id))
                .toList();
        if (!missing.isEmpty()) {
            add(findings, path, "specs linked to the Screen must reference every non-default Screen State with SHOW: " +
                    String.join(", ", missing) + ".");
        }
    }

    private record SpecSource(String path, String source) {}
    private record ScreenLinkTarget(Set<String> stateIds, Set<String> placementPaths) {}

    private Set<String> validateScreenLayers(String path, Object layersValue, boolean hasLayers,
            List<ValidationFinding> findings) {
        List<?> layers;
        if (!hasLayers || layersValue instanceof List<?> list && list.isEmpty()) {
            layers = List.of(Map.of("id", "base", "name", "Base"));
        } else if (layersValue instanceof List<?> list) {
            layers = list;
        } else {
            add(findings, path, "Screen layers must be a list.");
            return Set.of();
        }
        Set<String> layerIds = new HashSet<>();
        for (int index = 0; index < layers.size(); index++) {
            Object value = layers.get(index);
            String location = path + " layers[" + index + "]";
            if (!(value instanceof Map<?, ?> layer)) {
                add(findings, location, "Layer must be a mapping.");
                continue;
            }
            String id = string(layer.get("id"));
            if (id == null || !ID.matcher(id).matches()) {
                add(findings, location, "Layer id must use lowercase letters, numbers, and hyphens.");
            } else if (!layerIds.add(id)) {
                add(findings, location, "Layer id \"" + id + "\" is already used on this Screen.");
            }
            if (!(layer.get("name") instanceof String name) || name.isBlank()) {
                add(findings, location, "Layer name must be a non-empty string.");
            }
            if (layer.containsKey("visible") && !(layer.get("visible") instanceof Boolean)) {
                add(findings, location, "Layer visible must be a boolean.");
            }
            validateAllowedKeys(layer, location, Set.of("id", "name", "visible"), findings);
        }
        return layerIds;
    }

    private List<Map<?, ?>> validatePreviewStates(String path, Object value, boolean hasValue,
            List<ValidationFinding> findings) {
        if (!hasValue) return List.of(Map.of("id", "default", "name", "Default"));
        if (!(value instanceof List<?> states) || states.isEmpty()) {
            add(findings, path, "preview-states must be a non-empty list.");
            return List.of(Map.of("id", "default", "name", "Default"));
        }
        Set<String> ids = new HashSet<>();
        List<Map<?, ?>> result = new ArrayList<>();
        for (Object stateValue : states) {
            if (!(stateValue instanceof Map<?, ?> state) ||
                    string(state.get("id")) == null || !ID.matcher(string(state.get("id"))).matches()) {
                add(findings, path, "preview-states must have an id using lowercase letters, numbers, and hyphens.");
                continue;
            }
            String id = string(state.get("id"));
            if (!ids.add(id)) add(findings, path, "Screen State \"" + id + "\" is defined more than once.");
            if (!(state.get("name") instanceof String name) || name.isBlank()) {
                add(findings, path, "Screen State \"" + id + "\" must have a non-empty name.");
            }
            if (!"default".equals(id) &&
                    (!(state.get("description") instanceof String description) || description.isBlank())) {
                add(findings, path, "Screen State \"" + id + "\" must have a non-empty description.");
            }
            if (state.containsKey("description") &&
                    (!(state.get("description") instanceof String description) || description.isBlank())) {
                add(findings, path, "Screen State \"" + id + "\" description must be a non-empty string.");
            }
            if (state.containsKey("layers") && !(state.get("layers") instanceof Map<?, ?>)) {
                add(findings, path, "Screen State \"" + id + "\" layers must be a mapping.");
            }
            if (state.containsKey("placements") && !(state.get("placements") instanceof Map<?, ?>)) {
                add(findings, path, "Screen State \"" + id + "\" placements must be a mapping.");
            }
            if ("default".equals(id) && hasOverrides(state)) {
                add(findings, path, "default Screen State cannot contain overrides.");
            }
            validateAllowedKeys(state, path + " Screen State \"" + id + "\"",
                    Set.of("id", "name", "description", "layers", "placements"), findings);
            result.add(state);
        }
        if (!ids.contains("default")) add(findings, path, "preview-states must include the \"default\" state.");
        return result;
    }

    private boolean hasOverrides(Map<?, ?> state) {
        return state.get("layers") instanceof Map<?, ?> layers && !layers.isEmpty() ||
                state.get("placements") instanceof Map<?, ?> placements && !placements.isEmpty();
    }

    private Map<String, Map<?, ?>> loadMaterials(List<ValidationFinding> findings) {
        Map<String, Map<?, ?>> materials = new LinkedHashMap<>();
        Path directory = projectRoot.resolve("materials");
        if (!Files.exists(directory, LinkOption.NOFOLLOW_LINKS)) return materials;
        try {
            if (Files.isSymbolicLink(directory) || !Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS)) {
                add(findings, "materials", "Materials path must be a regular project directory.");
                return materials;
            }
            try (DirectoryStream<Path> entries = Files.newDirectoryStream(directory)) {
                for (Path entry : entries) {
                    validateMaterialFile(entry, materials, findings);
                }
            }
        } catch (IOException error) {
            add(findings, "materials", error.getMessage());
        }
        return materials;
    }

    private void validateMaterialFile(Path entry, Map<String, Map<?, ?>> materials,
            List<ValidationFinding> findings) throws IOException {
        String fileName = entry.getFileName().toString();
        if (Files.isSymbolicLink(entry)) {
            add(findings, "materials/" + fileName, "Material directories cannot contain symbolic links.");
            return;
        }
        if (Files.isDirectory(entry, LinkOption.NOFOLLOW_LINKS)) return;
        if (!Files.isRegularFile(entry, LinkOption.NOFOLLOW_LINKS)) {
            add(findings, "materials/" + fileName, "Material paths must be regular files.");
            return;
        }
        if (!fileName.toLowerCase().endsWith(".stml")) return;
        String relativePath = "materials/" + fileName;
        String expectedId = fileName.replaceFirst("\\.stml$", "");
        if (!ID.matcher(expectedId).matches()) {
            add(findings, relativePath, "Material filenames must use lowercase letters, numbers, and hyphens.");
            return;
        }
        String source = Files.readString(entry);
        Matcher frontMatter = FRONT_MATTER.matcher(source);
        if (!frontMatter.find()) {
            add(findings, relativePath, "Material must begin with a YAML front matter block delimited by \"---\".");
            return;
        }
        Map<?, ?> header;
        try {
            Object parsed = new Yaml(new SafeConstructor(new LoaderOptions())).load(frontMatter.group(1));
            if (!(parsed instanceof Map<?, ?> mapping)) {
                add(findings, relativePath, "Material front matter must contain a YAML mapping.");
                return;
            }
            header = mapping;
        } catch (RuntimeException error) {
            add(findings, relativePath, "Invalid Material front matter: " + error.getMessage());
            return;
        }
        validateMaterialHeader(relativePath, header, expectedId, findings);
        String body = source.substring(frontMatter.end());
        int bodyLineOffset = (int) source.substring(0, frontMatter.end()).chars().filter(character -> character == '\n').count();
        validateMaterialMarkup(relativePath, body, bodyLineOffset, findings);
        validateMaterialResources(relativePath, body, bodyLineOffset, findings);
        Set<String> declared = header.get("attributes") instanceof Map<?, ?> attributeMap
                ? attributeMap.keySet().stream().filter(String.class::isInstance)
                        .map(String.class::cast).collect(java.util.stream.Collectors.toSet())
                : Set.of();
        Matcher attributeReferences = MATERIAL_ATTRIBUTE.matcher(body);
        while (attributeReferences.find()) {
            if (!declared.contains(attributeReferences.group(1))) {
                addAtOffset(findings, relativePath,
                        "references undeclared attribute \"" + attributeReferences.group(1) + "\".",
                        body, attributeReferences.start(), bodyLineOffset);
                break;
            }
        }
        String id = string(header.get("id"));
        if (id != null && materials.values().stream().anyMatch(existing -> id.equals(existing.get("id")))) {
            add(findings, relativePath, "Material id \"" + id + "\" is already defined.");
        } else {
            materials.put(relativePath, header);
        }
    }

    private void validateMaterialHeader(String path, Map<?, ?> header, String expectedId,
            List<ValidationFinding> findings) {
        validateAllowedKeys(header, path + " front matter",
                Set.of("id", "name", "description", "type", "attributes", "preview-size"), findings);
        if (!expectedId.equals(header.get("id"))) add(findings, path, "front matter id must match filename \"" + expectedId + "\".");
        if (!(header.get("name") instanceof String name) || name.isBlank()) {
            add(findings, path, "front matter name must be a non-empty string.");
        }
        if (header.containsKey("description") && !(header.get("description") instanceof String)) {
            add(findings, path, "front matter description must be a string.");
        }
        if (!(header.get("type") instanceof String type) || !MATERIAL_TYPES.contains(type)) {
            add(findings, path, "front matter type must be one of: " + String.join(", ", MATERIAL_TYPES) + ".");
        }
        if (header.containsKey("preview-size")) {
            if (!(header.get("preview-size") instanceof Map<?, ?> size) ||
                    size.keySet().stream().anyMatch(key -> !Set.of("width", "height").contains(key))) {
                add(findings, path, "front matter preview-size must contain only width and height.");
            } else if (!isIntegerAtLeast(size.get("width"), 24) || !isIntegerAtLeast(size.get("height"), 24)) {
                add(findings, path, "front matter preview-size width and height must be integers of at least 24 pixels.");
            }
        }
        validateAttributeDefinitions(path + " front matter", header.get("attributes"), findings);
    }

    private void validateAttributeDefinitions(String path, Object value, List<ValidationFinding> findings) {
        if (value == null) return;
        if (!(value instanceof Map<?, ?> attributes)) {
            add(findings, path, "attributes must be a mapping.");
            return;
        }
        for (Map.Entry<?, ?> entry : attributes.entrySet()) {
            String name = string(entry.getKey());
            if (name == null || !name.matches("[a-zA-Z_][a-zA-Z0-9_-]*")) {
                add(findings, path, "attribute name \"" + entry.getKey() + "\" must use letters, numbers, underscores, or hyphens and start with a letter or underscore.");
                continue;
            }
            if (!(entry.getValue() instanceof Map<?, ?> definition)) {
                add(findings, path, "attribute \"" + name + "\" must be a mapping.");
                continue;
            }
            String type = string(definition.get("type"));
            if (!Set.of("string", "boolean", "list", "number").contains(type)) {
                add(findings, path, "attribute \"" + name + "\" has unsupported type \"" + type + "\".");
            }
            if (definition.containsKey("overridable") && !(definition.get("overridable") instanceof Boolean)) {
                add(findings, path, "attribute \"" + name + "\" overridable must be a boolean.");
            }
            if ("number".equals(type)) {
                String format = string(definition.get("format"));
                if (format == null || format.isBlank()) format = "decimal";
                if (!Set.of("integer", "decimal", "currency", "percentage").contains(format)) {
                    add(findings, path, "attribute \"" + name + "\" has unsupported number format \"" + format + "\".");
                }
            } else if (definition.containsKey("format")) {
                add(findings, path, "attribute \"" + name + "\" can only define a number format when its type is number.");
            }
            if ("list".equals(type)) {
                if (!(definition.get("options") instanceof List<?> options) || options.isEmpty()) {
                    add(findings, path, "list attribute \"" + name + "\" must define at least one option.");
                } else if (options.stream().anyMatch(option -> !(option instanceof String)) ||
                        new HashSet<>(options).size() != options.size()) {
                    add(findings, path, "list attribute \"" + name + "\" options must be unique strings.");
                }
            } else if (definition.containsKey("options")) {
                add(findings, path, "attribute \"" + name + "\" can only define options when its type is list.");
            }
            if (definition.containsKey("default") && !isValidAttributeValue(definition, definition.get("default"))) {
                add(findings, path, "attribute \"" + name + "\" has a default that does not match its type.");
            }
        }
    }

    private void validateMaterialMarkup(String path, String markup, int lineOffset,
            List<ValidationFinding> findings) {
        if (markup.isBlank()) {
            add(findings, path, "Material must contain one HTML element.", lineOffset + 1, 1);
            return;
        }
        String styles = "";
        Matcher styleTags = Pattern.compile("<style\\b[^>]*>([\\s\\S]*?)</style\\s*>", Pattern.CASE_INSENSITIVE).matcher(markup);
        while (styleTags.find()) styles += styleTags.group(1) + "\n";
        Matcher styleAttributes = Pattern.compile("\\bstyle\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]*))", Pattern.CASE_INSENSITIVE).matcher(markup);
        while (styleAttributes.find()) styles += firstNonNull(styleAttributes.group(1), styleAttributes.group(2), styleAttributes.group(3)) + "\n";
        styles = styles.replaceAll("/\\*[\\s\\S]*?\\*/", "");
        Matcher zIndex = Pattern.compile("(?:^|[;{])\\s*z-index\\s*:", Pattern.CASE_INSENSITIVE).matcher(styles);
        if (zIndex.find()) {
            Matcher zIndexInMarkup = Pattern.compile("z-index\\s*:", Pattern.CASE_INSENSITIVE).matcher(markup);
            int offset = zIndexInMarkup.find() ? zIndexInMarkup.start() : 0;
            addAtOffset(findings, path, "cannot set the CSS \"z-index\" property; Screen layers control Material stacking.",
                    markup, offset, lineOffset);
        }
        Matcher interactive = Pattern.compile("<(?:a|audio|base|button|embed|form|iframe|input|link|object|script|select|textarea|video)\\b",
                Pattern.CASE_INSENSITIVE).matcher(markup);
        if (interactive.find()) addAtOffset(findings, path,
                "cannot contain links, interactive controls, forms, scripts, or embedded documents.",
                markup, interactive.start(), lineOffset);
        if (Pattern.compile("data-specux-slot\\s*=", Pattern.CASE_INSENSITIVE).matcher(markup).find()) {
            Matcher slot = Pattern.compile("data-specux-slot\\s*=", Pattern.CASE_INSENSITIVE).matcher(markup);
            slot.find();
            addAtOffset(findings, path, "cannot define layout slots.", markup, slot.start(), lineOffset);
        }
        Matcher placeholder = Pattern.compile("\\$\\{").matcher(markup);
        while (placeholder.find()) {
            Matcher value = Pattern.compile("^\\$\\{([^}]*)}").matcher(markup.substring(placeholder.start()));
            if (!value.find() || !value.group(1).matches("attributes\\.[a-zA-Z_][a-zA-Z0-9_-]*")) {
                addAtOffset(findings, path, "contains a malformed or unsupported attribute placeholder.",
                        markup, placeholder.start(), lineOffset);
                break;
            }
        }
        validateHtmlRoots(path, markup, lineOffset, findings);
        Set<String> attributes = new HashSet<>();
        Matcher references = MATERIAL_ATTRIBUTE.matcher(markup);
        while (references.find()) attributes.add(references.group(1));
    }

    private void validateHtmlRoots(String path, String markup, int lineOffset,
            List<ValidationFinding> findings) {
        String source = markup.replaceAll("(?s)<!--.*?-->", "").replaceAll("(?is)<style\\b[^>]*>.*?</style\\s*>", "");
        Matcher tags = HTML_TAG.matcher(source);
        List<String> openTags = new ArrayList<>();
        int roots = 0;
        while (tags.find()) {
            String tag = tags.group(1).toLowerCase();
            boolean closing = tags.group().startsWith("</");
            if (closing) {
                if (openTags.isEmpty() || !openTags.remove(openTags.size() - 1).equals(tag)) {
                    addAtOffset(findings, path, "must use balanced HTML elements.", markup, tags.start(), lineOffset);
                    return;
                }
            } else {
                if (openTags.isEmpty() && ++roots > 1) {
                    addAtOffset(findings, path, "must contain one root HTML element and no layout group.",
                            markup, tags.start(), lineOffset);
                    return;
                }
                if (!tags.group().matches("(?s).*/\\s*>") && !VOID_ELEMENTS.contains(tag)) openTags.add(tag);
            }
        }
        if (!openTags.isEmpty() || roots != 1) {
            add(findings, path, "must contain one balanced root HTML element.", lineOffset + 1, 1);
        }
    }

    private void validateMaterialResources(String sourcePath, String markup, int lineOffset,
            List<ValidationFinding> findings) {
        List<ResourceReference> references = new ArrayList<>();
        Matcher tags = Pattern.compile("<([a-z][\\w:-]*)\\b([^>]*)>", Pattern.CASE_INSENSITIVE).matcher(markup);
        while (tags.find()) {
            Matcher attributes = RESOURCE_ATTRIBUTE.matcher(tags.group(2));
            while (attributes.find()) {
                String reference = firstNonNull(attributes.group(1), attributes.group(2), attributes.group(3));
                int valueOffset = attributes.group().lastIndexOf(reference);
                references.add(new ResourceReference(reference, tags.start(2) + attributes.start() + valueOffset));
            }
        }
        Matcher css = CSS_URL.matcher(markup);
        while (css.find()) {
            String reference = firstNonNull(css.group(1), css.group(2), css.group(3)).trim();
            references.add(new ResourceReference(reference, css.start() + css.group().indexOf(reference)));
        }
        Set<String> unique = new HashSet<>();
        for (ResourceReference resourceReference : references) {
            String reference = resourceReference.value();
            if (reference == null || reference.isBlank() || reference.startsWith("#") ||
                    reference.startsWith("data:image/") || reference.contains("${") || !unique.add(reference)) continue;
            String resource;
            try {
                String encodedPath = reference.split("[?#]", 2)[0].replace("+", "%2B");
                resource = java.net.URLDecoder.decode(encodedPath, java.nio.charset.StandardCharsets.UTF_8);
            } catch (IllegalArgumentException error) {
                addAtOffset(findings, sourcePath, "resource \"" + reference + "\" contains invalid URL escaping.",
                        markup, resourceReference.offset(), lineOffset);
                continue;
            }
            if (resource.matches("(?i)^[a-z][a-z0-9+.-]*:.*") || resource.startsWith("//") ||
                    resource.startsWith("/") || resource.contains("\\") || Arrays.asList(resource.split("/", -1)).contains("..")) {
                addAtOffset(findings, sourcePath, "resource \"" + reference + "\" must stay inside the project.",
                        markup, resourceReference.offset(), lineOffset);
                continue;
            }
            if (resource.isEmpty()) continue;
            try {
                resolve("materials/" + resource);
            } catch (IOException error) {
                addAtOffset(findings, sourcePath, "resource \"" + reference + "\" could not be resolved: " + error.getMessage(),
                        markup, resourceReference.offset(), lineOffset);
            }
        }
    }

    private record ResourceReference(String value, int offset) {}

    private void validateTheme(Object value, List<ValidationFinding> findings) {
        if (!(value instanceof String themePath) || themePath.isBlank()) {
            add(findings, "project.yml", "theme must name a Theme YAML file.");
            return;
        }
        Map<?, ?> theme = readYaml(themePath, findings);
        if (theme == null) return;
        validateAllowedKeys(theme, themePath, Set.of("tokens", "modes"), findings);
        if (theme.containsKey("tokens")) validateThemeTokens(theme.get("tokens"), themePath, findings);
        if (!theme.containsKey("modes")) return;
        if (theme.containsKey("tokens")) add(findings, themePath, "must define either tokens or modes, not both.");
        if (!(theme.get("modes") instanceof Map<?, ?> modes)) {
            add(findings, themePath, "modes must be a mapping.");
            return;
        }
        for (Map.Entry<?, ?> entry : modes.entrySet()) {
            String mode = string(entry.getKey());
            if (!THEME_MODES.contains(mode)) {
                add(findings, themePath, "defines unsupported theme mode \"" + mode + "\".");
                continue;
            }
            if (!(entry.getValue() instanceof Map<?, ?> variant)) {
                add(findings, themePath, mode + " mode must be a mapping.");
                continue;
            }
            validateAllowedKeys(variant, themePath + " " + mode + " mode", Set.of("tokens"), findings);
            if (variant.containsKey("tokens")) {
                validateThemeTokens(variant.get("tokens"), themePath + " " + mode + " mode", findings);
            }
        }
    }

    private void validateThemeTokens(Object value, String path, List<ValidationFinding> findings) {
        if (value == null) return;
        if (!(value instanceof Map<?, ?> tokens)) {
            add(findings, path, "tokens must be a mapping.");
            return;
        }
        for (Map.Entry<?, ?> entry : tokens.entrySet()) {
            String name = string(entry.getKey());
            if (name == null || !ID.matcher(name).matches()) {
                add(findings, path, "token name \"" + entry.getKey() + "\" must use lowercase letters, numbers, and hyphens.");
            }
            if (!(entry.getValue() instanceof String)) add(findings, path, "token \"" + entry.getKey() + "\" must be a string.");
        }
    }

    private SpecSource validateProjectSpec(String specPath, List<ValidationFinding> findings) {
        if (!specPath.matches("specs/[a-z0-9]+(?:-[a-z0-9]+)*\\.md")) {
            add(findings, "project.yml", "Project behavior spec must be saved under specs/ using a kebab-case filename.");
            return null;
        }
        String source = validateAndLoadSpec(specPath, findings);
        return source == null ? null : new SpecSource(specPath, source);
    }

    private String validateAndLoadSpec(String specPath, List<ValidationFinding> findings) {
        if (!specPath.matches("(?:specs/[a-z0-9]+(?:-[a-z0-9]+)*|screens/[a-z][a-z0-9-]*/specs/(?:screen|element-[a-z][a-z0-9-]*))\\.md")) {
            add(findings, specPath, "Behavior spec path is invalid.");
            return null;
        }
        String source = readText(specPath, findings);
        if (source == null) return null;
        validateSpecContent(specPath, source, findings);
        return source;
    }

    private void validateSpecContent(String path, String source, List<ValidationFinding> findings) {
        String[] lines = source.replace("\r\n", "\n").replace("\r", "\n").split("\n", -1);
        int purpose = -1;
        int requirements = -1;
        for (int index = 0; index < lines.length; index++) {
            if (lines[index].matches("## Purpose\\s*")) purpose = index;
            if (lines[index].matches("## Requirements\\s*")) requirements = index;
        }
        if (purpose < 0) add(findings, path, "Behavior spec must include a \"## Purpose\" section.");
        if (requirements < 0) add(findings, path, "Behavior spec must include a \"## Requirements\" section.");
        if (purpose < 0 || requirements < 0) return;
        if (purpose >= requirements) add(findings, path, "\"## Purpose\" must appear before \"## Requirements\".", requirements + 1, 1);
        boolean purposeHasDescription = false;
        for (int index = purpose + 1; index < requirements; index++) {
            purposeHasDescription |= !lines[index].isBlank();
        }
        if (!purposeHasDescription) add(findings, path, "\"## Purpose\" must contain a description.", purpose + 1, 1);
        boolean hasRequirement = false;
        int requirementsEnd = lines.length;
        for (int index = requirements + 1; index < lines.length; index++) {
            if (lines[index].matches("##\\s.*")) {
                requirementsEnd = index;
                break;
            }
        }
        boolean requirementHasScenario = false;
        ScenarioValidation scenario = null;
        for (int index = requirements + 1; index < lines.length; index++) {
            if (index >= requirementsEnd) break;
            String line = lines[index];
            if (line.startsWith("### Requirement:")) {
                if (scenario != null) {
                    validateScenario(path, lines, scenario, findings);
                    scenario = null;
                }
                if (hasRequirement && !requirementHasScenario) {
                    add(findings, path, "Each requirement must contain at least one scenario.", index + 1, 1);
                }
                hasRequirement = true;
                requirementHasScenario = false;
                String name = line.substring("### Requirement:".length()).trim();
                if (name.isEmpty()) {
                    add(findings, path, "Each \"### Requirement:\" heading must have a name.", index + 1, 1);
                } else if (name.length() >= 50) {
                    add(findings, path, "Requirement name \"" + name + "\" must be shorter than 50 characters.", index + 1, 1);
                }
                if (index + 1 >= requirementsEnd ||
                        !lines[index + 1].matches(".*\\b(?:SHALL|MUST|SHOULD|MAY)\\s+\\S.*")) {
                    add(findings, path, "Requirement \"" + name + "\" must be followed immediately by a normative SHALL, MUST, SHOULD, or MAY statement.", index + 1, 1);
                }
            } else if (line.startsWith("#### Scenario:")) {
                if (scenario != null) {
                    validateScenario(path, lines, scenario, findings);
                }
                requirementHasScenario = true;
                if (!line.matches("#### Scenario:\\s+\\S.*")) {
                    add(findings, path, "Scenario heading must have a name.", index + 1, 1);
                }
                scenario = new ScenarioValidation(index);
            } else if (scenario != null) {
                if (line.matches("\\s*-\\s+\\*\\*WHEN\\*\\*\\s+\\S.*")) scenario.whenSeen = true;
                if (line.matches("\\s*-\\s+\\*\\*THEN\\*\\*\\s+\\S.*")) scenario.thenSeen = true;
                if (line.contains("**SHOW**")) {
                    Matcher show = Pattern.compile("^\\s*-\\s+\\*\\*SHOW\\*\\*\\s+([a-z][a-z0-9-]*)\\s*$").matcher(line);
                    if (!show.matches()) {
                        add(findings, path, "SHOW steps must use the form \"- **SHOW** <state-id>\".",
                                index + 1, Math.max(1, line.indexOf("**SHOW**") + 1));
                    } else if (!scenario.thenSeen) {
                        add(findings, path, "A scenario \"- **SHOW** <state-id>\" step must follow its \"- **THEN** ...\" step.",
                                index + 1, line.indexOf("**SHOW**") + 1);
                    }
                }
            }
        }
        if (!hasRequirement) add(findings, path, "\"## Requirements\" must contain at least one \"### Requirement: <name>\" heading.", requirements + 1, 1);
        if (scenario != null) validateScenario(path, lines, scenario, findings);
        if (hasRequirement && !requirementHasScenario) {
            add(findings, path, "Each requirement must contain at least one scenario.");
        }
    }

    private void validateScenario(String path, String[] lines, ScenarioValidation scenario,
            List<ValidationFinding> findings) {
        if (!scenario.whenSeen || !scenario.thenSeen) {
            add(findings, path, "Each scenario must include \"- **WHEN** ...\" and \"- **THEN** ...\" steps.",
                    scenario.line + 1, 1);
        }
    }

    private static final class ScenarioValidation {
        private final int line;
        private boolean whenSeen;
        private boolean thenSeen;

        private ScenarioValidation(int line) {
            this.line = line;
        }
    }

    private boolean isIntegerAtLeast(Object value, int minimum) {
        return value instanceof Number number && number.doubleValue() == number.intValue() && number.intValue() >= minimum;
    }

    private boolean isValidAttributeValue(Map<?, ?> definition, Object value) {
        String type = string(definition.get("type"));
        return switch (type == null ? "" : type) {
            case "string" -> value instanceof String;
            case "boolean" -> value instanceof Boolean;
            case "list" -> value instanceof String text && definition.get("options") instanceof List<?> options &&
                    options.contains(text);
            case "number" -> value instanceof Number number &&
                    Double.isFinite(number.doubleValue()) &&
                    (!"integer".equals(definition.get("format")) || number.doubleValue() == number.intValue());
            default -> false;
        };
    }

    private void validateMaterialAttributes(Object attributesValue, Map<?, ?> material,
            String location, List<ValidationFinding> findings) {
        if (attributesValue == null) return;
        if (!(attributesValue instanceof Map<?, ?> attributes)) {
            add(findings, location, "attributes must be a mapping.");
            return;
        }
        Map<?, ?> definitions = material.get("attributes") instanceof Map<?, ?> map ? map : Map.of();
        for (Map.Entry<?, ?> entry : attributes.entrySet()) {
            String name = string(entry.getKey());
            Object definitionValue = definitions.get(name);
            if (!(definitionValue instanceof Map<?, ?> definition)) {
                add(findings, location, "uses undeclared Material attribute \"" + name + "\".");
            } else if (!Boolean.TRUE.equals(definition.get("overridable"))) {
                add(findings, location, "Material attribute \"" + name + "\" is not overridable.");
            } else if (!isValidAttributeValue(definition, entry.getValue())) {
                add(findings, location, "Material attribute \"" + name + "\" does not match its declared type.");
            }
        }
    }

    private void validatePlacement(String screenPath, Object value, String location, String parentLayer,
            boolean nested,
            Set<String> layerIds, Set<String> stateIds, Map<String, Map<?, ?>> materials,
            Set<String> placementIds, Map<String, Map<?, ?>> placementsById, List<ValidationFinding> findings) {
        if (!(value instanceof Map<?, ?> placement)) {
            add(findings, screenPath + " " + location, "Material must be a mapping.");
            return;
        }
        String fullLocation = screenPath + " " + location;
        String id = string(placement.get("id"));
        if (id == null || !ID.matcher(id).matches()) {
            add(findings, fullLocation, "id must use lowercase letters, numbers, and hyphens.");
        } else {
            if (!placementIds.add(id)) add(findings, fullLocation, "Material id \"" + id + "\" is already used on this Screen.");
            placementsById.put(id, placement);
        }
        if (placement.containsKey("note") && !(placement.get("note") instanceof String)) add(findings, fullLocation, "note must be a string.");
        if (placement.containsKey("visible") && !(placement.get("visible") instanceof Boolean)) add(findings, fullLocation, "visible must be a boolean.");
        validatePlacementVisibility(placement.get("visibility"), stateIds, fullLocation, findings);
        if (placement.containsKey("spec") || placement.containsKey("interactions")) {
            add(findings, fullLocation, "Materials are visual only; do not define behavior or interactions here.");
        }
        boolean group = "group".equals(placement.get("type"));
        validateAllowedKeys(placement, fullLocation, group ? GROUP_PROPERTIES : PLACEMENT_PROPERTIES, findings);
        String layer = parentLayer;
        if (!nested) {
            layer = string(placement.get("layer"));
            if (layer == null || !layerIds.contains(layer)) add(findings, fullLocation, "layer must reference a layer defined on this Screen.");
        } else if (placement.containsKey("layer")) {
            add(findings, fullLocation, "nested placements inherit their layer from the group.");
        }
        validatePlacementGeometry(placement, fullLocation, findings);
        validatePlacementTransforms(placement, fullLocation, findings);
        if (group) {
            if (!(placement.get("children") instanceof List<?> children) || children.isEmpty()) {
                add(findings, fullLocation, "group children must be a non-empty list.");
            } else {
                for (int index = 0; index < children.size(); index++) {
                    validatePlacement(screenPath, children.get(index), location + ".children[" + index + "]",
                            layer, true, layerIds, stateIds, materials, placementIds, placementsById, findings);
                }
            }
            return;
        }
        String source = string(placement.get("src"));
        Map<?, ?> material = materials.get(source);
        if (material == null) {
            add(findings, fullLocation, "src must reference a discovered Material STML file.");
        } else {
            validateMaterialAttributes(placement.get("attributes"), material, fullLocation, findings);
        }
    }

    private void validatePlacementVisibility(Object value, Set<String> stateIds, String location,
            List<ValidationFinding> findings) {
        if (value == null) return;
        if (!(value instanceof Map<?, ?> visibility)) {
            add(findings, location, "visibility must be a mapping of Screen State IDs to booleans.");
            return;
        }
        for (Map.Entry<?, ?> entry : visibility.entrySet()) {
            String stateId = string(entry.getKey());
            if (!stateIds.contains(stateId)) add(findings, location, "visibility references unknown Screen State \"" + stateId + "\".");
            if (!(entry.getValue() instanceof Boolean)) add(findings, location, "visibility for Screen State \"" + stateId + "\" must be a boolean.");
        }
    }

    private void validatePlacementTransforms(Map<?, ?> placement, String location,
            List<ValidationFinding> findings) {
        Object rotation = placement.get("rotation");
        if (rotation != null && (!(rotation instanceof Number number) || !Double.isFinite(number.doubleValue()))) {
            add(findings, location, "rotation must be a number.");
        }
        if (placement.containsKey("scale") && !isValidScale(placement.get("scale"))) {
            add(findings, location, "scale factors must be finite non-zero numbers.");
        }
        if (placement.containsKey("affine") && !isValidAffine(placement.get("affine"))) {
            add(findings, location, "affine must contain a non-singular a/b/c/d matrix.");
        }
    }

    private boolean isValidScale(Object value) {
        if (value instanceof Number number) return Double.isFinite(number.doubleValue()) && number.doubleValue() != 0;
        if (!(value instanceof Map<?, ?> scale) ||
                scale.keySet().stream().anyMatch(key -> !Set.of("x", "y").contains(key))) return false;
        return isNonZeroFinite(scale.get("x")) && isNonZeroFinite(scale.get("y"));
    }

    private boolean isValidAffine(Object value) {
        if (!(value instanceof Map<?, ?> matrix) ||
                matrix.keySet().stream().anyMatch(key -> !Set.of("a", "b", "c", "d").contains(key)) ||
                !matrix.keySet().containsAll(Set.of("a", "b", "c", "d"))) return false;
        if (!isFiniteNumber(matrix.get("a")) || !isFiniteNumber(matrix.get("b")) ||
                !isFiniteNumber(matrix.get("c")) || !isFiniteNumber(matrix.get("d"))) return false;
        double determinant = number(matrix.get("a")) * number(matrix.get("d")) -
                number(matrix.get("b")) * number(matrix.get("c"));
        return Math.abs(determinant) >= Math.ulp(1.0);
    }

    private boolean isFiniteNumber(Object value) {
        return value instanceof Number number && Double.isFinite(number.doubleValue());
    }

    private boolean isNonZeroFinite(Object value) {
        return isFiniteNumber(value) && number(value) != 0;
    }

    private double number(Object value) {
        return ((Number) value).doubleValue();
    }

    private void validateStateOverrides(String path, List<Map<?, ?>> states, Set<String> layerIds,
            Map<String, Map<?, ?>> placements, Map<String, Map<?, ?>> materials,
            List<ValidationFinding> findings) {
        for (Map<?, ?> state : states) {
            String stateId = string(state.get("id"));
            if (state.get("layers") instanceof Map<?, ?> overrides) {
                for (Map.Entry<?, ?> entry : overrides.entrySet()) {
                    String layerId = string(entry.getKey());
                    String location = path + " Screen State \"" + stateId + "\" layer \"" + layerId + "\"";
                    if (!layerIds.contains(layerId)) {
                        add(findings, path, "Screen State \"" + stateId + "\" references unknown layer \"" + layerId + "\".");
                    }
                    if (!(entry.getValue() instanceof Map<?, ?> override) ||
                            !override.keySet().equals(Set.of("visible")) ||
                            !(override.get("visible") instanceof Boolean)) {
                        add(findings, location, "must contain a boolean visible value.");
                    }
                }
            }
            if (state.get("placements") instanceof Map<?, ?> overrides) {
                for (Map.Entry<?, ?> entry : overrides.entrySet()) {
                    String placementId = string(entry.getKey());
                    String location = path + " Screen State \"" + stateId + "\" placement \"" + placementId + "\"";
                    Map<?, ?> placement = placements.get(placementId);
                    if (placement == null) {
                        add(findings, location, "does not reference a placement on this Screen.");
                        continue;
                    }
                    if (!(entry.getValue() instanceof Map<?, ?> override)) {
                        add(findings, location, "override must be a mapping.");
                        continue;
                    }
                    validateAllowedKeys(override, location, STATE_OVERRIDE_PROPERTIES, findings);
                    if (override.containsKey("visible") && !(override.get("visible") instanceof Boolean)) {
                        add(findings, location, "visible override must be a boolean.");
                    }
                    if (override.containsKey("position") && !isValidPosition(override.get("position"))) {
                        add(findings, location, "position override must contain numeric x and y values.");
                    }
                    if (override.containsKey("size") && !isValidSize(override.get("size"))) {
                        add(findings, location, "size override must contain width and height values of at least 24.");
                    }
                    if (override.containsKey("rotation") &&
                            (!(override.get("rotation") instanceof Number number) || !Double.isFinite(number.doubleValue()))) {
                        add(findings, location, "rotation override must be a number.");
                    }
                    if (override.containsKey("scale") && !isValidScale(override.get("scale"))) {
                        add(findings, location, "scale override factors must be finite non-zero numbers.");
                    }
                    if (override.containsKey("affine") && !isValidAffine(override.get("affine"))) {
                        add(findings, location, "affine override must contain a non-singular a/b/c/d matrix.");
                    }
                    if (override.containsKey("attributes")) {
                        if ("group".equals(placement.get("type")) ||
                                !(override.get("attributes") instanceof Map<?, ?>)) {
                            add(findings, location, "attributes override must be a mapping on a Material placement.");
                        } else {
                            String source = string(placement.get("src"));
                            Map<?, ?> material = materials.get(source);
                            Map<?, ?> attrs = (Map<?, ?>) override.get("attributes");
                            Map<String, Object> filtered = new LinkedHashMap<>();
                            attrs.forEach((key, value) -> {
                                if (value != null) filtered.put(string(key), value);
                            });
                            validateMaterialAttributes(filtered, material == null ? Map.of() : material,
                                    location, findings);
                        }
                    }
                }
            }
        }
    }

    private boolean isValidPosition(Object value) {
        return value instanceof Map<?, ?> position &&
                isFiniteNumber(position.get("x")) && isFiniteNumber(position.get("y"));
    }

    private boolean isValidSize(Object value) {
        return value instanceof Map<?, ?> size &&
                isFiniteNumber(size.get("width")) && number(size.get("width")) >= 24 &&
                isFiniteNumber(size.get("height")) && number(size.get("height")) >= 24;
    }

    private void validatePlacementGeometry(Map<?, ?> placement, String location,
            List<ValidationFinding> findings) {
        Object positionValue = placement.get("position");
        Object sizeValue = placement.get("size");
        if (!(positionValue instanceof Map<?, ?> position) ||
                !isFiniteNumber(position.get("x")) || !isFiniteNumber(position.get("y"))) {
            add(findings, location, "position must contain numeric x and y values.");
        }
        if (!(sizeValue instanceof Map<?, ?> size) ||
                !(size.get("width") instanceof Number width) || !Double.isFinite(width.doubleValue()) || width.doubleValue() < 24 ||
                !(size.get("height") instanceof Number height) || !Double.isFinite(height.doubleValue()) || height.doubleValue() < 24) {
            add(findings, location, "size must contain width and height values of at least 24.");
        }
    }

    private Map<?, ?> readYaml(String relativePath, List<ValidationFinding> findings) {
        String source = readText(relativePath, findings);
        if (source == null) return null;
        try {
            Object data = new Yaml(new SafeConstructor(new LoaderOptions())).load(source);
            if (!(data instanceof Map<?, ?> mapping)) {
                add(findings, relativePath, "YAML document must contain a mapping.");
                return null;
            }
            return mapping;
        } catch (MarkedYAMLException error) {
            int line = error.getProblemMark() == null ? 0 : error.getProblemMark().getLine() + 1;
            int column = error.getProblemMark() == null ? 0 : error.getProblemMark().getColumn() + 1;
            add(findings, relativePath, error.getProblem(), line, column);
            return null;
        } catch (RuntimeException error) {
            add(findings, relativePath, "Invalid YAML: " + error.getMessage());
            return null;
        }
    }

    private String readText(String relativePath, List<ValidationFinding> findings) {
        try {
            return Files.readString(resolve(relativePath));
        } catch (IOException | RuntimeException error) {
            add(findings, relativePath, error.getMessage() == null ? "Could not read project file." : error.getMessage());
            return null;
        }
    }

    private Path resolve(String relativePath) throws IOException {
        if (relativePath == null || relativePath.isBlank() || relativePath.startsWith("/") ||
                relativePath.contains("\\") || relativePath.contains("\0") ||
                java.util.Arrays.stream(relativePath.split("/", -1)).anyMatch(segment ->
                        segment.isEmpty() || segment.equals(".") || segment.equals("..") || segment.startsWith("."))) {
            throw new IOException("Project paths must be visible relative paths.");
        }
        Path root = projectRoot.toRealPath();
        Path target = root.resolve(relativePath.replace("/", java.io.File.separator)).normalize();
        if (!target.startsWith(root)) throw new IOException("Project path resolves outside the configured root.");
        Path current = root;
        for (Path segment : root.relativize(target)) {
            current = current.resolve(segment);
            if (Files.isSymbolicLink(current)) throw new IOException("Project paths cannot traverse symbolic links.");
        }
        if (!Files.isRegularFile(target, LinkOption.NOFOLLOW_LINKS)) {
            throw new IOException("Project file does not exist.");
        }
        return target;
    }

    private void validateAllowedKeys(Map<?, ?> data, String path, Set<String> allowed, List<ValidationFinding> findings) {
        for (Object key : data.keySet()) {
            if (!(key instanceof String text) || !allowed.contains(text)) {
                add(findings, path, "unsupported property \"" + key + "\".");
            }
        }
    }

    private String firstNonNull(String... values) {
        for (String value : values) {
            if (value != null) return value;
        }
        return "";
    }

    private void addAtOffset(List<ValidationFinding> findings, String path, String message,
            String source, int offset, int lineOffset) {
        int boundedOffset = Math.max(0, Math.min(offset, source.length()));
        String before = source.substring(0, boundedOffset);
        int line = lineOffset + (int) before.chars().filter(character -> character == '\n').count() + 1;
        int lastLineBreak = before.lastIndexOf('\n');
        int lastCarriageReturn = before.lastIndexOf('\r');
        int column = boundedOffset - Math.max(lastLineBreak, lastCarriageReturn);
        add(findings, path, message, line, column);
    }

    private String string(Object value) {
        return value instanceof String text ? text : null;
    }

    private ValidationResult result(List<ValidationFinding> findings) {
        List<String> errors = findings.stream()
                .map(finding -> finding.path() + (finding.line() == null ? "" : ":" + finding.line() + ":" + finding.column()) +
                        ": " + finding.message())
                .toList();
        return new ValidationResult(findings.isEmpty(), errors, List.copyOf(findings));
    }

    private void add(List<ValidationFinding> findings, String path, String message) {
        add(findings, path, message, null, null);
    }

    private void add(List<ValidationFinding> findings, String path, String message, Integer line, Integer column) {
        findings.add(new ValidationFinding(path, message, line, column));
    }
}
