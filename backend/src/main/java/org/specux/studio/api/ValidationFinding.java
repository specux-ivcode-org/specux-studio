package org.specux.studio.api;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "One project validation finding.")
public record ValidationFinding(
        @Schema(description = "Project-relative file containing the finding.")
        String path,
        @Schema(description = "Human-readable issue detail.")
        String message,
        @Schema(description = "One-based source line, when available.")
        Integer line,
        @Schema(description = "One-based source column, when available.")
        Integer column) {
}
