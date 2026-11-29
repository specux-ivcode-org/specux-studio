package org.specux.studio.api;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "File version mismatch returned when a save request is stale.")
public record FileVersionConflict(
        @Schema(description = "Project-relative file path.")
        String path,
        @Schema(description = "SHA-256 hash the client expected.")
        String expectedHash,
        @Schema(description = "Current UTF-8 content on disk.")
        String diskContent,
        @Schema(description = "Current SHA-256 hash on disk.")
        String diskHash) {
}
