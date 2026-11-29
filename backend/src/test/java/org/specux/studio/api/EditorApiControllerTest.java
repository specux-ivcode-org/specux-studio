package org.specux.studio.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class EditorApiControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void publishesSelectionAndManagesScreenAnnotations() throws Exception {
        Map<String, Object> selection = Map.of(
                "path", "/",
                "clientId", "b6a1e2e0-8d37-4f2c-9a65-c4f602d3be21",
                "selection", Map.of(
                        "view", "screen",
                        "screen", Map.of("id", "home")),
                "selected", List.of());
        mockMvc.perform(post("/api/v1/editor/selection")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(selection)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.updated").value(true));

        mockMvc.perform(get("/api/v1/editor/state"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.path").value("/"))
                .andExpect(jsonPath("$.screenAnnotations.screenId").value("home"));
        mockMvc.perform(get("/api/v1/status"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url").value("http://127.0.0.1:3000/"))
                .andExpect(jsonPath("$.connectedBrowsers").isNumber())
                .andExpect(jsonPath("$.selectionAvailable").value(true));

        Map<String, Object> annotation = Map.of(
                "id", "note-1",
                "tool", "note",
                "text", "Review this area",
                "points", List.of(Map.of("x", 20, "y", 30)));
        Map<String, Object> request = Map.of(
                "screenId", "home",
                "previewStateId", "default",
                "coordinateSpace", "screen canvas pixels",
                "canvasSize", Map.of("width", 800, "height", 600),
                "annotations", List.of(annotation));
        mockMvc.perform(post("/api/v1/editor/annotations")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.saved").value(1));

        mockMvc.perform(get("/api/v1/editor/annotations?screenId=home"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.annotations[0].text").value("Review this area"));

        mockMvc.perform(delete("/api/v1/editor/annotations?screenId=home"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cleared").value(1));
    }

    @Test
    void rejectsNonLocalRefreshOriginsAndReportsStatus() throws Exception {
        mockMvc.perform(post("/api/v1/editor/refresh")
                        .header("Origin", "https://example.com"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error", containsString("local editor")));
    }
}
