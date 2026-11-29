package org.specux.studio.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.Map;
import org.specux.studio.service.EditorSessionService;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/editor")
@Tag(name = "Editor session", description = "Inspect and control the browser editor session")
public class EditorApiController {
    private final EditorSessionService editorSession;

    public EditorApiController(EditorSessionService editorSession) {
        this.editorSession = editorSession;
    }

    @GetMapping("/state")
    @ApiErrors
    @Operation(summary = "Get the current editor state and selection")
    public Map<String, Object> getState() {
        return editorSession.getState();
    }

    @PostMapping("/selection")
    @ApiErrors
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The selection payload or local editor URL is invalid.")
    @Operation(summary = "Publish the active browser selection")
    public Map<String, Object> updateSelection(@RequestBody Map<String, Object> body) {
        return editorSession.updateSelection(body);
    }

    @GetMapping("/annotations")
    @ApiErrors
    @Operation(summary = "Get annotations for a Screen")
    public Map<String, Object> getAnnotations(@RequestParam(required = false) String screenId) {
        return editorSession.getAnnotations(screenId);
    }

    @PostMapping("/annotations")
    @ApiErrors
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The annotation set contains an invalid Screen, state, coordinate space, or point.")
    @Operation(summary = "Save Screen annotations and notify connected editors")
    public Map<String, Object> saveAnnotations(@RequestBody Map<String, Object> body) {
        return editorSession.saveAnnotations(body);
    }

    @DeleteMapping("/annotations")
    @ApiErrors
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The supplied Screen id is invalid.")
    @Operation(summary = "Clear annotations for one Screen or all Screens")
    public Map<String, Object> clearAnnotations(@RequestParam(required = false) String screenId) {
        if (screenId != null && !screenId.matches("[a-z][a-z0-9-]*")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid Screen id for clearing annotations.");
        }
        return editorSession.clearAnnotations(screenId);
    }

    @GetMapping("/render-annotations")
    @ApiErrors
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "No matching annotation set is available for this render.")
    @Operation(summary = "Get annotations for a Screen render request")
    public Map<String, Object> getRenderAnnotations(@RequestParam String screenId) {
        return editorSession.getRenderAnnotations(screenId);
    }

    @GetMapping(path = "/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @ApiErrors
    @Operation(summary = "Subscribe to editor events")
    public SseEmitter events() {
        return editorSession.connect();
    }

    @PostMapping("/refresh")
    @ApiErrors
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "The request origin is not a local editor.")
    @Operation(summary = "Ask connected editors to refresh after an external project change")
    public Map<String, Integer> refresh(@RequestHeader(name = "Origin", required = false) String origin) {
        validateOrigin(origin);
        editorSession.publishEvent("project-updated", Map.of("timestamp", java.time.Instant.now().toString()));
        return Map.of("notifiedBrowsers", editorSession.connectedBrowserCount());
    }

    @PostMapping("/image/capture")
    @ApiErrors
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "No active editor browser is available or the editor changed during capture.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "422", description = "The editor did not return a valid PNG image.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "503", description = "No connected editor can provide a screenshot.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "504", description = "The screenshot request timed out.")
    @Operation(summary = "Capture the active editor as a PNG")
    public EditorImageCapture captureImage() {
        return editorSession.captureEditorImage();
    }

    @PostMapping(path = "/image", consumes = "image/png")
    @ApiErrors
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The PNG body or capture identifiers are invalid.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "The image capture request is no longer active.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "202", description = "The PNG capture was accepted.")
    @Operation(summary = "Receive an editor PNG capture")
    public ResponseEntity<Map<String, Boolean>> uploadImage(
            @RequestParam String requestId,
            @RequestParam String clientId,
            @RequestBody byte[] image) {
        editorSession.receiveImage(requestId, clientId, image);
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(Map.of("received", true));
    }

    @PostMapping("/image/failure")
    @ApiErrors
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The failure report is invalid or its capture request has expired.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "202", description = "The reported capture failure was accepted.")
    @Operation(summary = "Report an editor image capture failure")
    public ResponseEntity<Map<String, Boolean>> reportImageFailure(@RequestBody Map<String, Object> body) {
        editorSession.reportImageFailure(body);
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(Map.of("received", true));
    }

    private void validateOrigin(String origin) {
        if (origin == null || origin.isBlank()) return;
        try {
            String host = java.net.URI.create(origin).getHost();
            if (host == null || !java.util.Set.of("localhost", "127.0.0.1", "::1").contains(host)) {
                throw new IllegalArgumentException();
            }
        } catch (IllegalArgumentException error) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Update requests must originate from the local editor.",
                    error);
        }
    }
}
