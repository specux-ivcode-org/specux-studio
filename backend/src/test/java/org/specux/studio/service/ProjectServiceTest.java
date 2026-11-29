package org.specux.studio.service;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.specux.studio.api.ProjectConflictException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ProjectServiceTest {
    @TempDir
    Path temporaryDirectory;

    @Test
    void initializesStarterProjectInsideTheConfiguredRoot() throws Exception {
        Path projectRoot = temporaryDirectory.resolve("project");
        ProjectService service = new ProjectService(projectRoot.toString(), "0.1.0-SNAPSHOT");

        var result = service.initialize();

        assertEquals("created", result.status());
        assertTrue(result.createdFiles().contains("project.yml"));
        assertTrue(Files.isRegularFile(projectRoot.resolve("project.yml")));
        assertTrue(Files.isRegularFile(projectRoot.resolve("screens/home/screen.yml")));
        assertEquals(List.of("home"), service.getProject().screens());
        assertTrue(service.getProject().initialized());
    }

    @Test
    void refusesToOverwriteAnyExistingStarterFile() throws Exception {
        Path projectRoot = temporaryDirectory.resolve("project");
        Files.createDirectories(projectRoot);
        Files.writeString(projectRoot.resolve("theme.yml"), "keep: existing");
        ProjectService service = new ProjectService(projectRoot.toString(), "0.1.0-SNAPSHOT");

        ProjectConflictException error = assertThrows(
                ProjectConflictException.class,
                service::initialize);

        assertEquals("theme.yml", error.conflicts().get(0).path());
        assertFalse(Files.exists(projectRoot.resolve("project.yml")));
        assertEquals("keep: existing", Files.readString(projectRoot.resolve("theme.yml")));
    }
}
