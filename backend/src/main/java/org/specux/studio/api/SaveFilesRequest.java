package org.specux.studio.api;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

@Schema(description = "Batch project-file mutation request.")
public record SaveFilesRequest(
        @Schema(description = "Files to create or save.")
        List<SaveFile> files,
        @Schema(description = "Files to delete.")
        List<DeleteFile> deletes) {
}
