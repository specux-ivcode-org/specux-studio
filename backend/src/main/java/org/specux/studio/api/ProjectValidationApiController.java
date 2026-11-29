package org.specux.studio.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.specux.studio.service.ProjectValidationService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/validation")
@Tag(name = "Project validation", description = "Validate project files and return structured findings")
public class ProjectValidationApiController {
    private final ProjectValidationService validationService;

    public ProjectValidationApiController(ProjectValidationService validationService) {
        this.validationService = validationService;
    }

    @GetMapping
    @ApiErrors
    @Operation(
            summary = "Validate the configured project",
            description = "Returns a result status, compatibility error strings, and structured file findings.")
    public ValidationResult validateProject() {
        return validationService.validate();
    }
}
