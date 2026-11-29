package org.specux.studio.api;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "One project-relative file to delete.")
public record DeleteFile(
        @Schema(description = "Path relative to the configured project root.")
        String path,
        @Schema(description = "Expected current SHA-256 hash to prevent deleting a file that changed.")
        String expectedHash) {
}
