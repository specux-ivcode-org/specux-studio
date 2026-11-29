package org.specux.studio.api;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Health and browser connection information for the local service.")
public record ApiStatus(
        @Schema(description = "Service health status.")
        String status,
        @Schema(description = "HTTP API version.")
        String apiVersion,
        @Schema(description = "Path to the generated OpenAPI document.")
        String openApi,
        @Schema(description = "Local base URL of the service.")
        String url,
        @Schema(description = "Number of connected editor browsers.")
        int connectedBrowsers,
        @Schema(description = "Whether a browser selection is currently available.")
        boolean selectionAvailable) {
}
