package org.specux.studio.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class ProjectFileApiControllerTest {
    @TempDir
    static Path temporaryDirectory;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @DynamicPropertySource
    static void configureProjectRoot(DynamicPropertyRegistry registry) {
        registry.add(
                "specux.project-root",
                () -> temporaryDirectory.resolve("project").toString());
    }

    @Test
    void listsReadsParsesAndSafelySavesProjectFiles() throws Exception {
        mockMvc.perform(post("/api/v1/project/initialize"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/files"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.files").isArray())
                .andExpect(jsonPath("$.files").value(org.hamcrest.Matchers.hasItem("theme.yml")))
                .andExpect(jsonPath("$.hashes['theme.yml']").isString());

        mockMvc.perform(get("/api/v1/files/theme.yml"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("text/yaml"))
                .andExpect(content().string(containsString("primary")));
        mockMvc.perform(get("/specux/theme.yml"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("primary")));

        mockMvc.perform(post("/api/v1/files/yaml/parse")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("source", "tokens:\n  primary: blue\n"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.tokens.primary").value("blue"));

        mockMvc.perform(post("/api/v1/files/yaml/parse")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("source", "- not-a-mapping"))))
                .andExpect(status().isBadRequest());

        Path theme = temporaryDirectory.resolve("project/theme.yml");
        String oldContent = Files.readString(theme);
        String expectedHash = HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(oldContent.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        String newContent = "tokens:\n  primary: '#000000'\n";
        String saveRequest = objectMapper.writeValueAsString(Map.of(
                "files", List.of(Map.of(
                        "path", "theme.yml",
                        "content", newContent,
                        "expectedHash", expectedHash))));
        mockMvc.perform(post("/api/v1/files")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(saveRequest))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.saved[0]").value("theme.yml"))
                .andExpect(jsonPath("$.hashes['theme.yml']").isString());
        org.junit.jupiter.api.Assertions.assertEquals(newContent, Files.readString(theme));

        String staleRequest = objectMapper.writeValueAsString(Map.of(
                "files", List.of(Map.of(
                        "path", "theme.yml",
                        "content", oldContent,
                        "expectedHash", expectedHash))));
        mockMvc.perform(post("/api/v1/files")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(staleRequest))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.conflicts[0].path").value("theme.yml"))
                .andExpect(jsonPath("$.conflicts[0].diskContent").value(newContent));

        mockMvc.perform(get("/api/v1/files/%2e%2e/README.md"))
                .andExpect(status().is4xxClientError());

        String workflowPath = "screens/home/workflows/checkout.mmd";
        String workflowSaveRequest = objectMapper.writeValueAsString(Map.of(
                "files", List.of(Map.of(
                        "path", workflowPath,
                        "content", "graph TD\n  start --> finish\n",
                        "create", true))));
        mockMvc.perform(post("/api/v1/files")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(workflowSaveRequest))
                .andExpect(status().isOk());

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .delete("/api/v1/files/workflow")
                        .param("path", workflowPath))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deleted").value(true));
        org.junit.jupiter.api.Assertions.assertFalse(Files.exists(
                temporaryDirectory.resolve("project").resolve(workflowPath)));

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .delete("/api/v1/files/workflow")
                        .param("path", "project.yml"))
                .andExpect(status().isBadRequest());
    }
}
