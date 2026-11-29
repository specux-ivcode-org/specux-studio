package org.specux.studio.api;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

@Schema(description = "Project validation result with compatibility errors and source-located findings.")
public record ValidationResult(
        @Schema(description = "Whether the project passed validation.")
        boolean valid,
        @Schema(description = "Human-readable validation errors.")
        List<String> errors,
        @Schema(description = "Structured findings with project-relative source locations when available.")
        List<ValidationFinding> findings) {
}
