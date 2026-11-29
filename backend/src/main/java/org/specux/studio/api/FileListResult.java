package org.specux.studio.api;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.Map;

@Schema(description = "Visible project files and their SHA-256 versions.")
public record FileListResult(
        @Schema(description = "Project-relative paths of visible files.")
        List<String> files,
        @Schema(description = "Current SHA-256 hashes keyed by project-relative path.")
        Map<String, String> hashes) {
}
