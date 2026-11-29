package org.specux.studio.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.io.IOException;
import org.specux.studio.service.ProjectService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/project")
@Tag(name = "Project", description = "Inspect or initialize the configured SpecUX project")
public class ProjectApiController {
    private final ProjectService projectService;

    public ProjectApiController(ProjectService projectService) {
        this.projectService = projectService;
    }

    @GetMapping
    @ApiErrors
    @Operation(
            summary = "Inspect the configured project",
            description = "Returns project metadata without exposing its absolute filesystem path.")
    public ProjectInfo getProject() throws IOException {
        return projectService.getProject();
    }

    @PostMapping("/initialize")
    @ApiErrors
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Starter files already exist and would be overwritten.")
    @Operation(
            summary = "Initialize the configured project root",
            description = """
                    Creates the SpecUX starter project in the configured project root.
                    The request does not accept a filesystem path and will not overwrite
                    any existing starter file.
                    """)
    public ProjectInitialization initialize() throws IOException {
        return projectService.initialize();
    }
}
