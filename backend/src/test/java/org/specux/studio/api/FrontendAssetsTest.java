package org.specux.studio.api;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class FrontendAssetsTest {
    @Autowired
    private MockMvc mockMvc;

    @Test
    void servesEditorAndSharedFrontendModulesFromTheApplication() throws Exception {
        mockMvc.perform(get("/"))
                .andExpect(status().isOk())
                .andExpect(forwardedUrl("index.html"));

        mockMvc.perform(get("/index.html"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("SpecUX")));

        mockMvc.perform(get("/app.mjs"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("/shared/ScreenGroups.mjs")));

        mockMvc.perform(get("/shared/ScreenGroups.mjs"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("getScreenPlacementIdPath")));
    }

    @Test
    void servesBrowserVendorModulesFromTheApplication() throws Exception {
        mockMvc.perform(get("/vendor/mermaid/mermaid.esm.min.mjs"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/vendor/yaml/browser/index.js"))
                .andExpect(status().isOk());
    }
}
