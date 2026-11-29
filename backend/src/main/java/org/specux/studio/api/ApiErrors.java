package org.specux.studio.api;

import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
@ApiResponse(
        responseCode = "default",
        description = "Handled request failures return an ApiError with a human-readable error and any file conflicts.",
        content = @Content(
                mediaType = "application/json",
                schema = @Schema(implementation = ApiError.class)))
public @interface ApiErrors {
}
