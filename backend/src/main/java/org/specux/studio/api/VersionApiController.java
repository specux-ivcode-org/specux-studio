package org.specux.studio.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/version")
@Tag(name = "System", description = "Local service and format version information")
public class VersionApiController {
    private final String formatVersion;

    public VersionApiController(@Value("${specux.format-version}") String formatVersion) {
        this.formatVersion = formatVersion;
    }

    @GetMapping
    @ApiErrors
    @Operation(
            summary = "Get supported SpecUX versions",
            description = "Returns the SpecUX artifact format version and HTTP API version.")
    public SpecuxVersion getVersion() {
        return new SpecuxVersion(formatVersion, "v1");
    }
}
