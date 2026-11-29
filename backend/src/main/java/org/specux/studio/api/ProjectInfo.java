package org.specux.studio.api;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

@Schema(description = "Metadata for the configured project without its absolute filesystem path.")
public record ProjectInfo(
        @Schema(description = "Whether a SpecUX project manifest is present.")
        boolean initialized,
        @Schema(description = "Project name from the manifest.")
        String name,
        @Schema(description = "Optional project description.")
        String description,
        @Schema(description = "SpecUX artifact format version.")
        String specuxVersion,
        @Schema(description = "Screen ids defined by the project.")
        List<String> screens) {
}
