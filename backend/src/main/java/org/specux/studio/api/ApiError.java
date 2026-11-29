package org.specux.studio.api;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

@Schema(description = "Structured error returned for handled API request failures.")
public record ApiError(
        @Schema(description = "Human-readable explanation of the failure.")
        String error,
        @Schema(description = "File-version conflicts, populated when a save was rejected to prevent overwriting external changes.")
        List<FileVersionConflict> conflicts) {
    public ApiError(String error) {
        this(error, List.of());
    }
}
