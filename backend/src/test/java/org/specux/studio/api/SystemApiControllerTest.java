package org.specux.studio.api;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class SystemApiControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void reportsLocalServiceAndGeneratedOpenApiPath() throws Exception {
        mockMvc.perform(get("/api/v1/status"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ok"))
                .andExpect(jsonPath("$.apiVersion").value("v1"))
                .andExpect(jsonPath("$.openApi").value("/v3/api-docs"));
    }

    @Test
    void servesGeneratedOpenApiForStatusOperation() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.info.title").value("SpecUX Local API"))
                .andExpect(jsonPath("$.paths['/api/v1/status'].get.summary",
                        containsString("Check the local SpecUX API")))
                .andExpect(jsonPath("$.paths['/api/v1/project'].get").exists())
                .andExpect(jsonPath("$.paths['/api/v1/project/initialize'].post").exists())
                .andExpect(jsonPath("$.paths['/api/v1/schemas/{type}']").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/v1/version'].get").exists())
                .andExpect(jsonPath("$.paths['/api/v1/validation'].get").exists())
                .andExpect(jsonPath("$.paths['/api/v1/files'].get").exists())
                .andExpect(jsonPath("$.paths['/api/v1/files'].post").exists())
                .andExpect(jsonPath("$.paths['/api/v1/editor/state'].get").exists())
                .andExpect(jsonPath("$.paths['/api/v1/editor/selection'].post").exists())
                .andExpect(jsonPath("$.paths['/api/v1/render/{screenId}'].get").exists())
                .andExpect(jsonPath("$.paths['/api/v1/files'].post.responses['default'].content['application/json'].schema.$ref",
                        containsString("ApiError")))
                .andExpect(jsonPath("$.paths['/api/v1/files'].post.responses['409'].description",
                        containsString("expected file versions")))
                .andExpect(jsonPath("$.paths['/api/v1/render/{screenId}'].get.responses['503'].description",
                        containsString("Chromium")))
                .andExpect(jsonPath("$.paths['/api/v1/render/{screenId}'].get.responses['200'].content['text/html'].schema.type",
                        containsString("string")))
                .andExpect(jsonPath("$.paths['/api/v1/render/{screenId}'].get.responses['200'].content['image/png'].schema.format",
                        containsString("binary")))
                .andExpect(jsonPath("$.paths['/api/v1/editor/image'].post.responses['202'].description",
                        containsString("accepted")))
                .andExpect(jsonPath("$.paths['/api/v1/editor/image'].post.responses['200']").doesNotExist())
                .andExpect(jsonPath("$.components.schemas.ApiError.properties.error.description",
                        containsString("Human-readable")));
    }

    @Test
    void servesInteractiveSwaggerUi() throws Exception {
        mockMvc.perform(get("/swagger-ui/index.html"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("Swagger UI")));
    }

    @Test
    void documentsHandledErrorsForEveryApiOperation() throws Exception {
        String response = mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        JsonNode paths = objectMapper.readTree(response).path("paths");
        Set<String> httpMethods = Set.of("get", "post", "put", "patch", "delete");

        paths.fields().forEachRemaining(path -> path.getValue().fields().forEachRemaining(method -> {
            if (!httpMethods.contains(method.getKey())) return;
            JsonNode operation = method.getValue();
            JsonNode defaultError = operation.path("responses").path("default");
            assertNotNull(operation.get("summary"), path.getKey() + " " + method.getKey() + " summary");
            assertTrue(
                    defaultError.path("content").path("application/json").path("schema").path("$ref")
                            .asText().endsWith("/ApiError"),
                    path.getKey() + " " + method.getKey() + " ApiError response");
        }));
    }

    @Test
    void exposesFormatVersionButDoesNotServeArtifactSchemas() throws Exception {
        mockMvc.perform(get("/api/v1/version"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.formatVersion").value("0.1.0-SNAPSHOT"))
                .andExpect(jsonPath("$.apiVersion").value("v1"));

        mockMvc.perform(get("/api/v1/schemas/project"))
                .andExpect(status().isNotFound());
    }
}
