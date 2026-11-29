package org.specux.studio.service;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.specux.studio.api.ValidationResult;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ProjectValidationServiceTest {
    @TempDir
    Path temporaryDirectory;

    @Test
    void acceptsTheRepositoryExampleProject() {
        Path projectRoot = Path.of("..", "specux").toAbsolutePath().normalize();

        ValidationResult result = new ProjectValidationService(projectRoot.toString()).validate();

        assertTrue(result.valid(), String.join("\n", result.errors()));
    }

    @Test
    void validatesMaterialDefinitionsScreenStatesAndThemeModes() throws Exception {
        Files.createDirectories(temporaryDirectory.resolve("screens/home"));
        Files.createDirectories(temporaryDirectory.resolve("materials"));
        Files.writeString(temporaryDirectory.resolve("project.yml"), """
                specux: 0.1.0-SNAPSHOT
                screens:
                  - id: home
                    file: screens/home/screen.yml
                theme: theme.yml
                """);
        Files.writeString(temporaryDirectory.resolve("theme.yml"), """
                modes:
                  light:
                    tokens:
                      surface: white
                  dark:
                    tokens:
                      surface: black
                """);
        Files.writeString(temporaryDirectory.resolve("screens/home/screen.yml"), """
                name: Home
                description: Example
                spec: screens/home/specs/screen.md
                layers:
                  - id: base
                    name: Base
                preview-states:
                  - id: default
                    name: Default
                  - id: open
                    name: Open
                    description: Dialog is open
                    placements:
                      submit:
                        visible: true
                materials:
                  - id: submit
                    src: materials/button.stml
                    attributes:
                      label: Submit
                    position: { x: 0, y: 0 }
                    size: { width: 120, height: 40 }
                    layer: base
                """);
        Files.writeString(temporaryDirectory.resolve("materials/button.stml"), """
                ---
                id: button
                name: Button
                type: button
                attributes:
                  label:
                    type: string
                    overridable: true
                ---
                <div>${attributes.label}</div>
                """);
        Files.createDirectories(temporaryDirectory.resolve("screens/home/specs"));
        Files.writeString(temporaryDirectory.resolve("screens/home/specs/screen.md"), """
                ## Purpose

                Describe the Screen.

                ## Requirements

                ### Requirement: Show the open state
                The Screen SHALL show the named state.

                #### Scenario: Open
                - **WHEN** the dialog opens
                - **THEN** the dialog is visible
                - **SHOW** open

                [Open state](specux://screen/home/screen.yml?state=open)
                """);

        ProjectValidationService service = new ProjectValidationService(temporaryDirectory.toString());
        ValidationResult valid = service.validate();
        assertTrue(valid.valid(), String.join("\n", valid.errors()));

        Files.writeString(temporaryDirectory.resolve("theme.yml"), """
                name: Unsupported
                modes:
                  neon:
                    tokens:
                      BadToken: 42
                """);
        Files.writeString(temporaryDirectory.resolve("screens/home/screen.yml"), """
                name: Home
                description: Example
                spec: screens/home/specs/screen.md
                layers:
                  - id: base
                    name: Base
                preview-states:
                  - id: default
                    name: Default
                  - id: open
                    name: Open
                    description: Dialog is open
                    placements:
                      unknown:
                        visible: true
                materials:
                  - id: submit
                    src: materials/button.stml
                    attributes:
                      label: 17
                    position: { x: 0, y: 0 }
                    size: { width: 120, height: 40 }
                    layer: base
                """);
        ValidationResult invalid = service.validate();
        assertFalse(invalid.valid());
        assertTrue(invalid.errors().stream().anyMatch(error -> error.contains("unsupported property \"name\"")));
        assertTrue(invalid.errors().stream().anyMatch(error -> error.contains("unsupported theme mode \"neon\"")));
        assertTrue(invalid.errors().stream().anyMatch(error -> error.contains("does not reference a placement")));
        assertTrue(invalid.errors().stream().anyMatch(error -> error.contains("does not match its declared type")));
    }

    @Test
    void validatesProjectSpecLinksAgainstOtherScreens() throws Exception {
        Files.createDirectories(temporaryDirectory.resolve("screens/home"));
        Files.createDirectories(temporaryDirectory.resolve("screens/settings"));
        Files.createDirectories(temporaryDirectory.resolve("screens/settings/specs"));
        Files.createDirectories(temporaryDirectory.resolve("specs"));
        Files.writeString(temporaryDirectory.resolve("project.yml"), """
                specux: 0.1.0-SNAPSHOT
                screens:
                  - id: home
                    file: screens/home/screen.yml
                  - id: settings
                    file: screens/settings/screen.yml
                theme: theme.yml
                spec: specs/product.md
                """);
        Files.writeString(temporaryDirectory.resolve("theme.yml"), "tokens:\n  surface: white\n");
        Files.writeString(temporaryDirectory.resolve("screens/home/screen.yml"), """
                name: Home
                description: Home screen
                materials: []
                """);
        Files.writeString(temporaryDirectory.resolve("screens/settings/screen.yml"), """
                name: Settings
                description: Settings screen
                spec: screens/settings/specs/screen.md
                preview-states:
                  - id: default
                    name: Default
                  - id: open
                    name: Open
                    description: Settings are open
                materials: []
                """);
        Files.writeString(temporaryDirectory.resolve("screens/settings/specs/screen.md"), """
                ## Purpose

                Describe the Settings screen.

                ## Requirements

                ### Requirement: Show the open state
                The Screen SHALL expose its open state.

                #### Scenario: Open settings
                - **WHEN** settings are opened
                - **THEN** the settings content is shown
                - **SHOW** open
                """);
        Path projectSpec = temporaryDirectory.resolve("specs/product.md");
        String validSpec = """
                ## Purpose

                Describe the product.

                ## Requirements

                ### Requirement: Settings navigation
                The product SHALL show settings.

                #### Scenario: Open settings
                - **WHEN** a user opens settings
                - **THEN** the settings screen is shown

                [Open settings](specux://screen/settings/screen.yml?state=open)
                """;
        Files.writeString(projectSpec, validSpec);

        ProjectValidationService service = new ProjectValidationService(temporaryDirectory.toString());
        ValidationResult valid = service.validate();
        assertTrue(valid.valid(), String.join("\n", valid.errors()));

        String invalidSpec = validSpec.replace("?state=open", "?state=missing");
        Files.writeString(projectSpec, invalidSpec);
        ValidationResult invalid = service.validate();
        assertFalse(invalid.valid());
        assertTrue(invalid.findings().stream().anyMatch(finding ->
                finding.path().equals("specs/product.md") &&
                        finding.message().contains("Screen State \"missing\" is not available on Screen \"settings\"") &&
                        finding.line() != null && finding.column() != null));
    }
}
