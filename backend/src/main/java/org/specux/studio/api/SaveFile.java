package org.specux.studio.api;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "One project-relative file to create or save.")
public record SaveFile(
        @Schema(description = "Path relative to the configured project root.")
        String path,
        @Schema(description = "Text content to save.")
        String content,
        @Schema(description = "Structured YAML-compatible data to serialize as the file content.")
        Object data,
        @Schema(description = "When true, fail if the file already exists.")
        Boolean create,
        @Schema(description = "Expected current SHA-256 hash; required for updates and deletes to prevent lost writes.")
        String expectedHash) {
}
