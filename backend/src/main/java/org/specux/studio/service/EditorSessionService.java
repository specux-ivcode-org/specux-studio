package org.specux.studio.service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.specux.studio.api.EditorImageCapture;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@Service
public class EditorSessionService {
    private static final long IMAGE_CAPTURE_TIMEOUT_SECONDS = 20;
    private static final int MAX_ANNOTATIONS = 200;
    private static final int MAX_POINTS = 2048;
    private static final java.util.Set<String> TOOLS =
            java.util.Set.of("pen", "circle", "rectangle", "arrow", "highlight", "note");

    private final Map<String, SseEmitter> eventClients = new ConcurrentHashMap<>();
    private final Map<String, Map<String, Object>> annotations = new ConcurrentHashMap<>();
    private final Map<String, PendingImageCapture> pendingCaptures = new ConcurrentHashMap<>();
    private volatile Map<String, Object> selection = new HashMap<>();

    public int connectedBrowserCount() {
        return eventClients.size();
    }

    public boolean selectionAvailable() {
        return selection.get("selection") != null;
    }

    public SseEmitter connect() {
        String clientId = UUID.randomUUID().toString();
        SseEmitter emitter = new SseEmitter(0L);
        eventClients.put(clientId, emitter);
        emitter.onCompletion(() -> eventClients.remove(clientId));
        emitter.onTimeout(() -> eventClients.remove(clientId));
        emitter.onError(error -> eventClients.remove(clientId));
        return emitter;
    }

    public void publishEvent(String name, Object data) {
        List<String> disconnected = new ArrayList<>();
        eventClients.forEach((clientId, emitter) -> {
            try {
                emitter.send(SseEmitter.event().name(name).data(data));
            } catch (Exception error) {
                emitter.completeWithError(error);
                disconnected.add(clientId);
            }
        });
        disconnected.forEach(eventClients::remove);
    }

    public synchronized Map<String, Object> updateSelection(Map<String, Object> body) {
        validateSelection(body);
        Map<String, Object> next = new HashMap<>(selection);
        for (String key : List.of("path", "file", "type", "name", "preview", "selection", "selected",
                "annotationContext", "annotations", "clientId")) {
            if (body.containsKey(key)) next.put(key, body.get(key));
        }
        next.put("updatedAt", Instant.now().toString());
        selection = next;
        return Map.of("updated", true);
    }

    public Map<String, Object> getState() {
        Map<String, Object> result = new HashMap<>();
        for (String key : List.of("path", "file", "type", "name", "preview", "selected",
                "annotationContext", "annotations")) {
            if (selection.containsKey(key)) result.put(key, selection.get(key));
        }
        String screenId = currentScreenId();
        if (screenId != null) {
            Map<String, Object> screenAnnotations = getAnnotations(screenId);
            result.put("screenAnnotations", screenAnnotations);
            Object screenItems = screenAnnotations.get("annotations");
            result.put("annotated",
                    screenItems instanceof List<?> list && !list.isEmpty() || hasEditorAnnotations());
        } else {
            result.put("annotated", hasEditorAnnotations());
        }
        return result;
    }

    public Map<String, Object> getAnnotations(String screenId) {
        if (screenId == null) {
            screenId = currentScreenId();
        }
        Map<String, Object> existing = screenId == null ? null : annotations.get(screenId);
        Map<String, Object> result = new HashMap<>();
        result.put("screenId", screenId);
        result.put("coordinateSpace", "screen canvas pixels");
        result.put("annotations", existing == null ? List.of() : existing.get("annotations"));
        result.put("updatedAt", existing == null ? null : existing.get("updatedAt"));
        if (existing != null) {
            result.put("canvasSize", existing.get("canvasSize"));
            result.put("previewStateId", existing.get("previewStateId"));
        }
        return result;
    }

    public Map<String, Object> getRenderAnnotations(String screenId) {
        Map<String, Object> result = annotations.get(screenId);
        if (result == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No matching annotation set is available for this render.");
        }
        return result;
    }

    public Map<String, Object> saveAnnotations(Map<String, Object> body) {
        Map<String, Object> normalized = validateAnnotationSet(body);
        String screenId = (String) normalized.get("screenId");
        normalized.put("updatedAt", Instant.now().toString());
        annotations.put(screenId, normalized);
        publishEvent("annotations-updated", Map.of(
                "screenId", screenId,
                "updatedAt", normalized.get("updatedAt")));
        return Map.of(
                "screenId", screenId,
                "saved", ((List<?>) normalized.get("annotations")).size(),
                "cached", false,
                "updatedAt", normalized.get("updatedAt"));
    }

    public Map<String, Object> clearAnnotations(String screenId) {
        List<String> clearedIds;
        if (screenId == null) {
            clearedIds = List.copyOf(annotations.keySet());
            annotations.clear();
        } else {
            clearedIds = annotations.containsKey(screenId) ? List.of(screenId) : List.of();
            annotations.remove(screenId);
        }
        Map<String, Object> event = new HashMap<>();
        event.put("screenId", screenId);
        event.put("cleared", true);
        event.put("updatedAt", Instant.now().toString());
        publishEvent("annotations-updated", event);
        return Map.of("cleared", clearedIds.size(), "screenIds", clearedIds);
    }

    public EditorImageCapture captureEditorImage() {
        String path = string(selection.get("path"));
        String clientId = string(selection.get("clientId"));
        if (path == null || clientId == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "No active editor browser has published its selection.");
        }
        if (eventClients.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "No editor browser is connected to capture an image.");
        }
        String requestId = UUID.randomUUID().toString();
        CompletableFuture<byte[]> result = new CompletableFuture<>();
        pendingCaptures.put(requestId, new PendingImageCapture(clientId, result));
        publishEvent("capture-editor-image", Map.of("requestId", requestId, "clientId", clientId));
        try {
            byte[] image = result.get(IMAGE_CAPTURE_TIMEOUT_SECONDS, TimeUnit.SECONDS);
            if (!clientId.equals(selection.get("clientId"))) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "The active editor changed during image capture. Retry.");
            }
            return new EditorImageCapture(
                    java.util.Base64.getEncoder().encodeToString(image),
                    getState());
        } catch (TimeoutException error) {
            throw new ResponseStatusException(
                    HttpStatus.GATEWAY_TIMEOUT,
                    "The active editor did not respond to the image capture request.",
                    error);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Image capture was interrupted.", error);
        } catch (ExecutionException error) {
            Throwable cause = error.getCause();
            throw new ResponseStatusException(
                    cause instanceof ResponseStatusException status ? status.getStatusCode() : HttpStatus.UNPROCESSABLE_ENTITY,
                    cause == null ? "The editor could not capture an image." : cause.getMessage(),
                    cause);
        } finally {
            pendingCaptures.remove(requestId);
        }
    }

    public void receiveImage(String requestId, String clientId, byte[] image) {
        PendingImageCapture pending = pendingCaptures.get(requestId);
        if (pending == null || !pending.clientId().equals(clientId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This image capture request is no longer active.");
        }
        if (image == null || image.length < 8 ||
                !java.util.Arrays.equals(
                        java.util.Arrays.copyOf(image, 8),
                        new byte[] {(byte) 137, 80, 78, 71, 13, 10, 26, 10})) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The editor did not provide a valid PNG image.");
        }
        pending.result().complete(image);
    }

    public void reportImageFailure(Map<String, Object> body) {
        String requestId = string(body.get("requestId"));
        String clientId = string(body.get("clientId"));
        String message = string(body.get("message"));
        PendingImageCapture pending = pendingCaptures.get(requestId);
        if (pending == null || !pending.clientId().equals(clientId) || message == null || message.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This image capture failure report is invalid or expired.");
        }
        pending.result().completeExceptionally(new ResponseStatusException(
                HttpStatus.UNPROCESSABLE_ENTITY,
                "The active editor could not capture an image: " + message.substring(0, Math.min(500, message.length()))));
    }

    private Map<String, Object> validateAnnotationSet(Map<String, Object> body) {
        String screenId = string(body.get("screenId"));
        String stateId = string(body.get("previewStateId"));
        Object canvasValue = body.get("canvasSize");
        Object annotationsValue = body.get("annotations");
        if (!isId(screenId) || !isId(stateId) ||
                !"screen canvas pixels".equals(body.get("coordinateSpace")) ||
                !(canvasValue instanceof Map<?, ?> canvas) ||
                !(canvas.get("width") instanceof Number width) || width.intValue() < 1 || width.intValue() > 16384 ||
                !(canvas.get("height") instanceof Number height) || height.intValue() < 1 || height.intValue() > 16384 ||
                !(annotationsValue instanceof List<?> values) || values.size() > MAX_ANNOTATIONS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Annotations must include a valid Screen, state, canvas size, and coordinate space.");
        }
        List<Map<String, Object>> clean = new ArrayList<>();
        java.util.Set<String> ids = new java.util.HashSet<>();
        for (Object value : values) {
            if (!(value instanceof Map<?, ?> annotation) ||
                    !validAnnotation(annotation, width.doubleValue(), height.doubleValue(), ids)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Each annotation must have a unique id, supported tool, and valid points.");
            }
            Map<String, Object> copy = new HashMap<>();
            copy.put("id", annotation.get("id"));
            copy.put("tool", annotation.get("tool"));
            copy.put("points", annotation.get("points"));
            if (annotation.containsKey("text")) copy.put("text", annotation.get("text"));
            if (annotation.containsKey("target")) copy.put("target", annotation.get("target"));
            clean.add(copy);
        }
        Map<String, Object> result = new HashMap<>();
        result.put("screenId", screenId);
        result.put("previewStateId", stateId);
        result.put("coordinateSpace", "screen canvas pixels");
        result.put("canvasSize", Map.of("width", width.intValue(), "height", height.intValue()));
        result.put("annotations", clean);
        return result;
    }

    private boolean validAnnotation(
            Map<?, ?> annotation,
            double width,
            double height,
            java.util.Set<String> ids) {
        String id = string(annotation.get("id"));
        String tool = string(annotation.get("tool"));
        Object pointsValue = annotation.get("points");
        if (id == null || id.length() > 100 || !ids.add(id) || !TOOLS.contains(tool) ||
                !(pointsValue instanceof List<?> points) || points.isEmpty() || points.size() > MAX_POINTS) return false;
        Object text = annotation.get("text");
        if (text != null && (!(text instanceof String value) || value.length() > 500)) return false;
        for (Object value : points) {
            if (!(value instanceof Map<?, ?> point) ||
                    !(point.get("x") instanceof Number x) || !(point.get("y") instanceof Number y) ||
                    !Double.isFinite(x.doubleValue()) || !Double.isFinite(y.doubleValue()) ||
                    x.doubleValue() < 0 || x.doubleValue() > width ||
                    y.doubleValue() < 0 || y.doubleValue() > height) return false;
        }
        return true;
    }

    private void validateSelection(Map<String, Object> body) {
        if (body == null || !body.containsKey("selection") ||
                body.get("selection") != null && !(body.get("selection") instanceof Map<?, ?>)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selection updates must contain an object or null.");
        }
        Object path = body.get("path");
        if (path != null && (!(path instanceof String value) || !value.startsWith("/") || value.startsWith("//"))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selection path must be a local absolute URL path.");
        }
        Object type = body.get("type");
        if (type != null && !List.of("screen", "workflow", "spec", "theme", "project", "material").contains(type)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selection type is unsupported.");
        }
    }

    private String currentScreenId() {
        Object selectionValue = selection.get("selection");
        if (!(selectionValue instanceof Map<?, ?> selected)) return null;
        Object screenValue = selected.get("screen");
        if (!(screenValue instanceof Map<?, ?> screen)) return null;
        return string(screen.get("id"));
    }

    private boolean hasEditorAnnotations() {
        return selection.get("annotations") instanceof List<?> list && !list.isEmpty();
    }

    private boolean isId(String value) {
        return value != null && value.matches("[a-z][a-z0-9-]*");
    }

    private String string(Object value) {
        return value instanceof String text ? text : null;
    }

    private record PendingImageCapture(String clientId, CompletableFuture<byte[]> result) {}
}
