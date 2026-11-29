package org.specux.studio.api;

import java.nio.file.Path;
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
class ScreenRenderControllerTest {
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
    void reportsInvalidFormatsAndUnknownScreensBeforeStartingTheBrowser() throws Exception {
        mockMvc.perform(post("/api/v1/project/initialize"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/render/home?format=pdf"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error", containsString("html or image")));

        mockMvc.perform(get("/api/v1/render/missing"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error", containsString("Unknown Screen")));
    }
}
