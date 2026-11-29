package org.specux.studio.api;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.Map;

@Schema(description = "Screenshot captured from the active editor and the associated editor state.")
public record EditorImageCapture(
        @Schema(description = "Base64-encoded PNG image.")
        String image,
        @Schema(description = "Editor state reported with the captured image.")
        Map<String, Object> state) {
}
