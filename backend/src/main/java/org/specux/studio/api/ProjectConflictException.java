package org.specux.studio.api;

import java.util.List;

public class ProjectConflictException extends RuntimeException {
    private final List<FileVersionConflict> conflicts;

    public ProjectConflictException(List<String> conflicts) {
        this("Project initialization would overwrite existing files.",
                conflicts.stream()
                        .map(path -> new FileVersionConflict(path, null, null, null))
                        .toList());
    }

    public ProjectConflictException(String message, List<FileVersionConflict> conflicts) {
        super(message);
        this.conflicts = List.copyOf(conflicts);
    }

    public List<FileVersionConflict> conflicts() {
        return conflicts;
    }
}
