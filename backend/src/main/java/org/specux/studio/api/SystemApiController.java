package org.specux.studio.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.specux.studio.service.EditorSessionService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
@Tag(name = "System", description = "Local service discovery and health")
public class SystemApiController {
    private final EditorSessionService editorSession;
    private final int port;

    public SystemApiController(
            EditorSessionService editorSession,
            @Value("${server.port:3000}") int port) {
        this.editorSession = editorSession;
        this.port = port;
    }

    @GetMapping("/status")
    @ApiErrors
    @Operation(
            summary = "Check the local SpecUX API",
            description = "Returns service availability and the generated OpenAPI document path.")
    public ApiStatus status() {
        return new ApiStatus(
                "ok",
                "v1",
                "/v3/api-docs",
                "http://127.0.0.1:" + port + "/",
                editorSession.connectedBrowserCount(),
                editorSession.selectionAvailable());
    }
}
