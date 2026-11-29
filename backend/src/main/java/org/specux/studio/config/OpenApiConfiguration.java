package org.specux.studio.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfiguration {
    @Bean
    OpenAPI specuxOpenApi() {
        return new OpenAPI().info(new Info()
                .title("SpecUX Local API")
                .version("v1")
                .description("""
                        API for the local SpecUX editor and project operations.
                        This service is intended for loopback access. Retrieve this
                        generated document to discover supported operations, inputs,
                        responses, and side effects before calling the API.
                        """));
    }
}
