package org.specux.studio.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.io.IOException;
import java.util.Map;
import org.specux.studio.service.ProjectFileService;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Project files", description = "Confined project file access and validated persistence")
public class ProjectFileApiController {
    private final ProjectFileService projectFileService;

    public ProjectFileApiController(ProjectFileService projectFileService) {
        this.projectFileService = projectFileService;
    }

    @GetMapping("/api/v1/files")
    @ApiErrors
    @Operation(summary = "List project files and their SHA-256 versions")
    public FileListResult listFiles() throws IOException {
        return projectFileService.listFiles();
    }

    @GetMapping("/api/v1/files/{*path}")
    @ApiErrors
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The project-relative path is invalid or escapes the configured root.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "The project file does not exist.")
    @Operation(
            summary = "Read a project file",
            description = "Reads a visible regular file below the configured project root.")
    public ResponseEntity<byte[]> readFile(@PathVariable String path) throws IOException {
        String relativePath = path.startsWith("/") ? path.substring(1) : path;
        byte[] content = projectFileService.readFile(relativePath);
        return ResponseEntity.ok()
                .contentType(mediaType(relativePath))
                .header("X-Content-Type-Options", "nosniff")
                .body(content);
    }

    @GetMapping("/specux/{*path}")
    @ApiErrors
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The project-relative resource path is invalid or escapes the configured root.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "The project resource does not exist.")
    @Operation(
            summary = "Serve a project resource to the editor",
            description = "Provides same-origin access to configured project assets used by the browser editor.")
    public ResponseEntity<byte[]> readEditorResource(@PathVariable String path) throws IOException {
        String relativePath = path.startsWith("/") ? path.substring(1) : path;
        return ResponseEntity.ok()
                .contentType(mediaType(relativePath))
                .header("X-Content-Type-Options", "nosniff")
                .body(projectFileService.readFile(relativePath));
    }

    @PostMapping("/api/v1/files/yaml/parse")
    @ApiErrors
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The YAML source is not text or does not contain a valid mapping.")
    @Operation(summary = "Parse a YAML mapping")
    public Map<String, Object> parseYaml(@RequestBody Map<String, Object> request) {
        Object source = request.get("source");
        if (!(source instanceof String yamlSource)) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.BAD_REQUEST,
                    "YAML source must be text.");
        }
        return Map.of("data", projectFileService.parseYaml(yamlSource));
    }

    @PostMapping("/api/v1/files/yaml/stringify")
    @ApiErrors
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The request does not contain a YAML-compatible mapping.")
    @Operation(summary = "Serialize a YAML mapping")
    public Map<String, String> stringifyYaml(@RequestBody Map<String, Object> request) {
        Object data = request.get("data");
        return Map.of("source", projectFileService.stringifyYaml(data));
    }

    @PostMapping("/api/v1/files")
    @ApiErrors
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The batch request, paths, file content, or expected hashes are invalid.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "One or more expected file versions do not match disk; conflicts include the current content and hash.")
    @Operation(
            summary = "Save or delete a batch of project files",
            description = """
                    Validates project-relative paths and file content, checks expected SHA-256 versions,
                    and returns conflicts rather than overwriting externally changed files.
                    """)
    public SaveFilesResult saveFiles(@RequestBody SaveFilesRequest request) throws IOException {
        return projectFileService.saveFiles(request);
    }

    @DeleteMapping("/api/v1/files/workflow")
    @ApiErrors
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The path does not identify a Screen-owned workflow.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "The workflow file does not exist.")
    @Operation(summary = "Delete one Screen-owned Mermaid workflow")
    public Map<String, Object> deleteWorkflow(@RequestParam String path) throws IOException {
        if (!path.matches("screens/[a-z][a-z0-9-]*/workflows/[a-z][a-z0-9-]*\\.mmd")) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.BAD_REQUEST,
                    "Only Screen workflow Mermaid files can be deleted.");
        }
        projectFileService.deleteWorkflow(path);
        return Map.of("deleted", true);
    }

    private MediaType mediaType(String path) {
        String lowerPath = path.toLowerCase();
        if (lowerPath.endsWith(".yml") || lowerPath.endsWith(".yaml")) return MediaType.parseMediaType("text/yaml; charset=UTF-8");
        if (lowerPath.endsWith(".mmd") || lowerPath.endsWith(".md")) return MediaType.parseMediaType("text/markdown; charset=UTF-8");
        if (lowerPath.endsWith(".stml")) return MediaType.parseMediaType("text/plain; charset=UTF-8");
        if (lowerPath.endsWith(".html")) return MediaType.TEXT_HTML;
        if (lowerPath.endsWith(".css")) return MediaType.valueOf("text/css");
        if (lowerPath.endsWith(".svg")) return MediaType.valueOf("image/svg+xml");
        if (lowerPath.endsWith(".png")) return MediaType.IMAGE_PNG;
        if (lowerPath.endsWith(".jpg") || lowerPath.endsWith(".jpeg")) return MediaType.IMAGE_JPEG;
        return MediaType.APPLICATION_OCTET_STREAM;
    }
}
