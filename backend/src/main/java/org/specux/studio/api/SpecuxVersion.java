package org.specux.studio.api;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Supported SpecUX artifact format and HTTP API versions.")
public record SpecuxVersion(
        @Schema(description = "SpecUX artifact format version.")
        String formatVersion,
        @Schema(description = "HTTP API version.")
        String apiVersion) {
}
