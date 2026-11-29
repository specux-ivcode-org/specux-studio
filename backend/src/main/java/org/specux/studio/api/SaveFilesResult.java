package org.specux.studio.api;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.Map;

@Schema(description = "Files changed by a successful batch request.")
public record SaveFilesResult(
        @Schema(description = "Project-relative paths saved.")
        List<String> saved,
        @Schema(description = "Project-relative paths deleted.")
        List<String> deleted,
        @Schema(description = "New SHA-256 hashes keyed by saved path.")
        Map<String, String> hashes) {
}
