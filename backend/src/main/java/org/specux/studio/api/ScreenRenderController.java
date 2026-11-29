package org.specux.studio.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.specux.studio.service.ScreenRenderService;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/render")
@Tag(name = "Screen rendering", description = "Render a validated Screen to HTML or PNG")
public class ScreenRenderController {
    private final ScreenRenderService renderService;

    public ScreenRenderController(ScreenRenderService renderService) {
        this.renderService = renderService;
    }

    @GetMapping("/{screenId}")
    @ApiErrors
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The render format or Screen id is invalid.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "The Screen or requested Screen State does not exist.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "422", description = "The project is invalid or the browser could not render the requested Screen.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "413", description = "Rendered image or browser output exceeds the 32 MB response limit.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "503", description = "No Chromium-based browser is available.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "504", description = "The browser renderer timed out.")
    @io.swagger.v3.oas.annotations.responses.ApiResponse(
            responseCode = "200",
            description = "Rendered Screen output.",
            content = {
                @Content(mediaType = "text/html", schema = @Schema(type = "string")),
                @Content(mediaType = "image/png", schema = @Schema(type = "string", format = "binary"))
            })
    @Operation(
            summary = "Render a Screen",
            description = """
                    Uses the configured Chromium-based browser to render a Screen in its requested state.
                    HTML responses inline project assets; image responses are PNG bytes. Set annotations=true
                    to include the active editor's cached Screen annotations.
                    """)
    public ResponseEntity<?> render(
            @PathVariable String screenId,
            @Parameter(description = "Output representation: html or image")
            @RequestParam(defaultValue = "html") String format,
            @RequestParam(required = false) String state,
            @RequestParam(defaultValue = "false") boolean annotations) throws Exception {
        if ("image".equals(format)) {
            return ResponseEntity.ok()
                    .contentType(MediaType.IMAGE_PNG)
                    .body(renderService.renderImage(screenId, state, annotations));
        }
        if ("html".equals(format)) {
            return ResponseEntity.ok()
                    .contentType(MediaType.TEXT_HTML)
                    .body(renderService.renderHtml(screenId, state, annotations));
        }
        throw new org.springframework.web.server.ResponseStatusException(
                org.springframework.http.HttpStatus.BAD_REQUEST,
                "Render format must be html or image.");
    }
}
