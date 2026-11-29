package org.specux.studio.api;

import java.nio.file.Path;
import java.nio.file.Files;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class ProjectApiControllerTest {
    @TempDir
    static Path temporaryDirectory;

    @Autowired
    private MockMvc mockMvc;

    @DynamicPropertySource
    static void configureProjectRoot(DynamicPropertyRegistry registry) {
        registry.add(
                "specux.project-root",
                () -> temporaryDirectory.resolve("project").toString());
    }

    @Test
    void initializesAndDiscoversProjectWithoutOverwritingFiles() throws Exception {
        mockMvc.perform(post("/api/v1/project/initialize"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("created"))
                .andExpect(jsonPath("$.createdFiles").isArray());

        mockMvc.perform(get("/api/v1/project"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.initialized").value(true))
                .andExpect(jsonPath("$.name").value("SpecUX Project"))
                .andExpect(jsonPath("$.screens[0]").value("home"));

        mockMvc.perform(get("/api/v1/validation"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.valid").value(true))
                .andExpect(jsonPath("$.errors").isEmpty());

        Files.writeString(
                temporaryDirectory.resolve("project").resolve("screens/home/screen.yml"),
                "name: Home\nmaterials: []\n");
        mockMvc.perform(get("/api/v1/validation"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.valid").value(false))
                .andExpect(jsonPath("$.errors").isNotEmpty())
                .andExpect(jsonPath("$.findings[0].path").exists());

        mockMvc.perform(post("/api/v1/project/initialize"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error", containsString("would overwrite")))
                .andExpect(jsonPath("$.conflicts[0].path").value("project.yml"));
    }
}
