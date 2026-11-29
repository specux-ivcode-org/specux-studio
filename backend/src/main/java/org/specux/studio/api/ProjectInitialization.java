package org.specux.studio.api;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

@Schema(description = "Result of initializing a new SpecUX project.")
public record ProjectInitialization(
        @Schema(description = "Initialization outcome.")
        String status,
        @Schema(description = "Project-relative starter files created.")
        List<String> createdFiles) {
}
