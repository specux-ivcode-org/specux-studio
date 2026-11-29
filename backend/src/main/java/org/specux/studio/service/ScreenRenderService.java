package org.specux.studio.service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.specux.studio.api.ProjectInfo;
import org.specux.studio.api.ValidationResult;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ScreenRenderService {
    private static final Pattern RENDER_HTML_ATTRIBUTE = Pattern.compile(
            "data-specux-render-html=\"([A-Za-z0-9+/=]+)\"");
    private static final Pattern RENDER_HEIGHT_ATTRIBUTE = Pattern.compile(
            "data-specux-render-height=\"(\\d+)\"");
    private static final int MAX_OUTPUT_BYTES = 32 * 1024 * 1024;
    private static final int MAX_RENDER_HEIGHT = 16384;
    private static final byte[] PNG_SIGNATURE = new byte[] {(byte) 137, 80, 78, 71, 13, 10, 26, 10};

    private final ProjectService projectService;
    private final ProjectFileService projectFileService;
    private final ProjectValidationService validationService;
    private final EditorSessionService editorSession;
    private final String baseUrl;
    private final String configuredBrowser;

    public ScreenRenderService(
            ProjectService projectService,
            ProjectFileService projectFileService,
            ProjectValidationService validationService,
            EditorSessionService editorSession,
            @Value("${server.port:3000}") int port,
            @Value("${SPECUX_BROWSER:}") String configuredBrowser) {
        this.projectService = projectService;
        this.projectFileService = projectFileService;
        this.validationService = validationService;
        this.editorSession = editorSession;
        this.baseUrl = "http://127.0.0.1:" + port + "/";
        this.configuredBrowser = configuredBrowser;
    }

    public String renderHtml(String screenId, String stateId, boolean withAnnotations) throws Exception {
        validateRequest(screenId, stateId);
        Map<String, Object> dom = runBrowser(createUrl(screenId, stateId, withAnnotations, "html"), null, 1000);
        Matcher htmlMatch = RENDER_HTML_ATTRIBUTE.matcher(stringValue(dom.get("output")));
        if (!htmlMatch.find()) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "The browser could not render that Screen as HTML.");
        }
        String html = new String(Base64.getDecoder().decode(htmlMatch.group(1)), StandardCharsets.UTF_8);
        return inlineProjectResources(html);
    }

    public byte[] renderImage(String screenId, String stateId, boolean withAnnotations) throws Exception {
        validateRequest(screenId, stateId);
        String url = createUrl(screenId, stateId, withAnnotations, "image");
        Map<String, Object> measurement = runBrowser(url, null, 1000);
        Matcher heightMatch = RENDER_HEIGHT_ATTRIBUTE.matcher(stringValue(measurement.get("output")));
        if (!heightMatch.find()) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "The browser could not measure the rendered Screen height.");
        }
        int height;
        try {
            height = Integer.parseInt(heightMatch.group(1));
        } catch (NumberFormatException error) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "The browser returned an invalid Screen height.", error);
        }
        if (height < 1 || height > MAX_RENDER_HEIGHT) {
            throw new ResponseStatusException(
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "Rendered Screen height exceeds the 16384px image limit.");
        }
        Path screenshot = Files.createTempFile("specux-render-", ".png");
        try {
            runBrowser(url, screenshot, height);
            byte[] image = Files.readAllBytes(screenshot);
            if (image.length < PNG_SIGNATURE.length ||
                    !java.util.Arrays.equals(
                            java.util.Arrays.copyOf(image, PNG_SIGNATURE.length),
                            PNG_SIGNATURE)) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "The browser did not produce a valid PNG image.");
            }
            if (image.length > MAX_OUTPUT_BYTES) {
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Rendered PNG exceeds the 32 MB response limit.");
            }
            return image;
        } finally {
            Files.deleteIfExists(screenshot);
        }
    }

    private void validateRequest(String screenId, String stateId) throws Exception {
        if (screenId == null || !screenId.matches("[a-z][a-z0-9-]*")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Screen id is invalid.");
        }
        ValidationResult validation = validationService.validate();
        if (!validation.valid()) {
            throw new ResponseStatusException(
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "Project validation failed: " + String.join("; ", validation.errors()));
        }
        ProjectInfo project = projectService.getProject();
        if (!project.screens().contains(screenId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Unknown Screen \"" + screenId + "\".");
        }
        if (stateId == null) return;
        String source = new String(
                projectFileService.readFile("screens/" + screenId + "/screen.yml"),
                StandardCharsets.UTF_8);
        Map<?, ?> screen = projectFileService.parseYaml(source);
        Object statesValue = screen.get("preview-states");
        boolean found = "default".equals(stateId);
        if (statesValue instanceof List<?> states) {
            found = states.stream()
                    .filter(Map.class::isInstance)
                    .map(Map.class::cast)
                    .anyMatch(state -> stateId.equals(state.get("id")));
        }
        if (!found) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND,
                    "Unknown Screen State \"" + stateId + "\" for Screen \"" + screenId + "\".");
        }
        if (!stateId.matches("[a-z][a-z0-9-]*")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Screen State id is invalid.");
        }
    }

    private String createUrl(String screenId, String stateId, boolean withAnnotations, String format) {
        StringBuilder url = new StringBuilder(baseUrl)
                .append("?render=").append(screenId)
                .append("&format=").append(format);
        if (stateId != null) url.append("&state=").append(stateId);
        if (withAnnotations) url.append("&annotations=true");
        return url.toString();
    }

    private Map<String, Object> runBrowser(String url, Path screenshot, int height) throws Exception {
        Path browser = findBrowser();
        Path output = Files.createTempFile("specux-browser-", ".log");
        Path profile = Files.createTempDirectory("specux-browser-profile-");
        try {
            List<String> command = new java.util.ArrayList<>();
            command.add(browser.toString());
            command.add("--headless");
            command.add("--disable-gpu");
            command.add("--no-first-run");
            command.add("--no-default-browser-check");
            command.add("--hide-scrollbars");
            command.add("--window-size=1440," + height);
            command.add("--virtual-time-budget=10000");
            command.add("--user-data-dir=" + profile);
            if (System.getProperty("os.name").toLowerCase().contains("linux") &&
                    "root".equals(System.getProperty("user.name"))) {
                command.add("--no-sandbox");
            }
            if (screenshot == null) command.add("--dump-dom");
            else command.add("--screenshot=" + screenshot);
            command.add(url);
            Process process = new ProcessBuilder(command)
                    .redirectErrorStream(true)
                    .redirectOutput(output.toFile())
                    .start();
            int timeoutSeconds = Math.max(1, Integer.getInteger("specux.render-timeout-seconds", 60));
            if (!process.waitFor(timeoutSeconds, TimeUnit.SECONDS)) {
                process.destroyForcibly();
                process.waitFor(5, TimeUnit.SECONDS);
                throw new ResponseStatusException(HttpStatus.GATEWAY_TIMEOUT, "Browser renderer timed out.");
            }
            long outputSize = Files.size(output);
            if (outputSize > MAX_OUTPUT_BYTES) {
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Browser renderer output exceeded the 32 MB limit.");
            }
            String result = Files.readString(output);
            if (process.exitValue() != 0) {
                String details = result.lines().skip(Math.max(0, result.lines().count() - 8)).reduce("", (a, b) -> a + b + "\n").trim();
                throw new ResponseStatusException(
                        HttpStatus.UNPROCESSABLE_ENTITY,
                        "Browser rendering failed" + (details.isBlank() ? "." : ": " + details));
            }
            return Map.of("output", result);
        } finally {
            Files.deleteIfExists(output);
            deleteTemporaryDirectory(profile);
        }
    }

    private Path findBrowser() {
        java.util.ArrayList<Path> candidates = new java.util.ArrayList<>();
        if (!configuredBrowser.isBlank()) candidates.add(Path.of(configuredBrowser));
        String programFiles = System.getenv("ProgramFiles");
        String localAppData = System.getenv("LOCALAPPDATA");
        if (programFiles != null) {
            candidates.add(Path.of(programFiles, "Google", "Chrome", "Application", "chrome.exe"));
            candidates.add(Path.of(programFiles, "Microsoft", "Edge", "Application", "msedge.exe"));
        }
        if (localAppData != null) {
            candidates.add(Path.of(localAppData, "Google", "Chrome", "Application", "chrome.exe"));
            candidates.add(Path.of(localAppData, "Microsoft", "Edge", "Application", "msedge.exe"));
        }
        candidates.addAll(List.of(
                Path.of("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
                Path.of("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"),
                Path.of("/usr/bin/chromium"),
                Path.of("/usr/bin/chromium-browser"),
                Path.of("/usr/bin/google-chrome"),
                Path.of("/usr/bin/microsoft-edge")));
        for (Path candidate : candidates) {
            if (Files.isRegularFile(candidate)) return candidate;
        }
        throw new ResponseStatusException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "A Chromium-based browser is required. Set SPECUX_BROWSER to its executable path.");
    }

    private String inlineProjectResources(String html) throws IOException {
        String prefix = baseUrl + "specux/";
        Matcher matcher = Pattern.compile("https?://[^\\\"'()< >\\s]+").matcher(html);
        java.util.LinkedHashSet<String> urls = new java.util.LinkedHashSet<>();
        while (matcher.find()) {
            if (matcher.group().startsWith(prefix)) urls.add(matcher.group());
        }
        for (String resourceUrl : urls) {
            String encodedPath = resourceUrl.substring(prefix.length()).split("[?#]", 2)[0];
            String path = java.net.URLDecoder.decode(encodedPath.replace("+", "%2B"), StandardCharsets.UTF_8);
            byte[] content = projectFileService.readFile(path);
            String contentType = contentType(path);
            String dataUrl = "data:" + contentType + ";base64," + Base64.getEncoder().encodeToString(content);
            html = html.replace(resourceUrl, dataUrl);
        }
        return html;
    }

    private String contentType(String path) {
        String lowerPath = path.toLowerCase();
        if (lowerPath.endsWith(".css")) return "text/css";
        if (lowerPath.endsWith(".avif")) return "image/avif";
        if (lowerPath.endsWith(".bmp")) return "image/bmp";
        if (lowerPath.endsWith(".gif")) return "image/gif";
        if (lowerPath.endsWith(".ico")) return "image/x-icon";
        if (lowerPath.endsWith(".jpeg") || lowerPath.endsWith(".jpg")) return "image/jpeg";
        if (lowerPath.endsWith(".png")) return "image/png";
        if (lowerPath.endsWith(".svg")) return "image/svg+xml";
        if (lowerPath.endsWith(".webp")) return "image/webp";
        if (lowerPath.endsWith(".woff")) return "font/woff";
        if (lowerPath.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    private String stringValue(Object value) {
        return value instanceof String text ? text : "";
    }

    private void deleteTemporaryDirectory(Path directory) throws IOException {
        try (var paths = Files.walk(directory)) {
            for (Path path : paths.sorted(java.util.Comparator.reverseOrder()).toList()) {
                Files.deleteIfExists(path);
            }
        }
    }
}
