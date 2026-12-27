package tech.rbmod.ultimate;

import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Keeps the phone's copy of the game in step with the repo. Files are stored
 * under the id git gives them, and the list that says which file is which is
 * only replaced once every download has arrived, so a dropped connection
 * always leaves a playable game. No Android classes: it is tested on a PC.
 */
public final class Updater {
    static final String REPO = "jaxsonbunch/retro-bowl-modded";
    static final String ROOT = "retro-bowl-ultimate/game/";

    // Overridden by the tests.
    public static String zipUrl = "https://codeload.github.com/" + REPO + "/zip/refs/heads/main";
    public static String apiUrl = "https://api.github.com/repos/" + REPO;
    public static String rawUrl = "https://raw.githubusercontent.com/" + REPO;

    public interface Progress { void bytes(long soFar); }

    private final File dir, blobs, list;

    public Updater(File dir) {
        this.dir = dir;
        this.blobs = new File(dir, "blobs");
        this.list = new File(dir, "index.tsv");
    }

    public boolean installed() { return list.isFile(); }

    /** Game path to file id. */
    public Map<String, String> index() {
        Map<String, String> map = new HashMap<String, String>();
        try (BufferedReader in = reader(list)) {
            in.readLine(); // the release the list came from
            for (String line; (line = in.readLine()) != null; ) {
                int tab = line.indexOf('\t');
                if (tab > 0) map.put(line.substring(tab + 1), line.substring(0, tab));
            }
        } catch (IOException ignored) { }
        return map;
    }

    public File blob(String id) { return new File(blobs, id); }

    private String release() {
        try (BufferedReader in = reader(list)) { String s = in.readLine(); return s == null ? "" : s; }
        catch (IOException e) { return ""; }
    }

    /** Not used by the game: the original's packed build. */
    static boolean wanted(String file) {
        return file.length() > 0 && !file.endsWith("/") && !file.startsWith("game-packs/")
            && !file.startsWith("../") && !file.contains("/../");
    }

    /** First launch: the whole game in one download, about 110 MB. */
    public void install(Progress progress) throws IOException {
        blobs.mkdirs();
        Map<String, String> next = new TreeMap<String, String>();
        HttpURLConnection c = open(zipUrl);
        try (Counting raw = new Counting(c.getInputStream(), progress);
             ZipInputStream zip = new ZipInputStream(new BufferedInputStream(raw, 65536))) {
            for (ZipEntry e; (e = zip.getNextEntry()) != null; ) {
                String name = e.getName();
                int at = name.indexOf('/') + 1;
                if (e.isDirectory() || !name.startsWith(ROOT, at)) continue;
                String file = name.substring(at + ROOT.length());
                if (!wanted(file)) continue;
                byte[] data = drain(zip);
                String id = id(data);
                save(id, data);
                next.put(file, id);
            }
        } finally { c.disconnect(); }
        if (!next.containsKey("index.html")) throw new IOException("the download was incomplete");
        write("", next);
    }

    /** Fetches whatever changed since last time. Returns how many files. */
    public int update() throws IOException, InterruptedException {
        final String head = new String(get(apiUrl + "/commits/main", "application/vnd.github.sha"), "UTF-8").trim();
        if (!head.matches("[0-9a-f]{40}")) throw new IOException("unexpected release id");
        if (head.equals(release())) return 0;
        String tree = new String(get(apiUrl + "/git/trees/" + head + "?recursive=1", "application/vnd.github+json"), "UTF-8");
        Map<String, String> next = parse(tree);
        if (!next.containsKey("index.html")) throw new IOException("file list was incomplete");
        Map<String, String> missing = new LinkedHashMap<String, String>();
        for (Map.Entry<String, String> e : next.entrySet())
            if (!blob(e.getValue()).isFile()) missing.put(e.getValue(), e.getKey());
        blobs.mkdirs();
        ExecutorService pool = Executors.newFixedThreadPool(6);
        try {
            List<Callable<Void>> jobs = new ArrayList<Callable<Void>>();
            for (final Map.Entry<String, String> e : missing.entrySet()) {
                jobs.add(new Callable<Void>() {
                    public Void call() throws IOException {
                        byte[] data = get(rawUrl + "/" + head + "/" + ROOT + encode(e.getValue()), "*/*");
                        if (!id(data).equals(e.getKey())) throw new IOException("damaged download: " + e.getValue());
                        save(e.getKey(), data);
                        return null;
                    }
                });
            }
            for (Future<Void> done : pool.invokeAll(jobs)) {
                try { done.get(); }
                catch (ExecutionException e) { throw new IOException(e.getCause()); }
            }
        } finally { pool.shutdownNow(); }
        write(head, next);
        return missing.size();
    }

    /** Removes files no longer listed. Only safe before the game starts. */
    public void tidy() {
        Set<String> used = new HashSet<String>(index().values());
        File[] all = blobs.listFiles();
        if (used.isEmpty() || all == null) return;
        for (File f : all) if (!used.contains(f.getName())) f.delete();
    }

    static Map<String, String> parse(String tree) throws IOException {
        if (Pattern.compile("\"truncated\"\\s*:\\s*true").matcher(tree).find()) throw new IOException("file list was cut short");
        Map<String, String> map = new TreeMap<String, String>();
        Matcher m = Pattern.compile("\\{\\s*\"path\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"\\s*,\\s*\"mode\"\\s*:\\s*\"\\d+\"\\s*,"
            + "\\s*\"type\"\\s*:\\s*\"blob\"\\s*,\\s*\"sha\"\\s*:\\s*\"([0-9a-f]{40})\"").matcher(tree);
        while (m.find()) {
            String path = m.group(1).replaceAll("\\\\(.)", "$1");
            if (path.startsWith(ROOT) && wanted(path.substring(ROOT.length())))
                map.put(path.substring(ROOT.length()), m.group(2));
        }
        return map;
    }

    static String id(byte[] data) throws IOException {
        try {
            MessageDigest sha = MessageDigest.getInstance("SHA-1");
            sha.update(("blob " + data.length + "\0").getBytes("UTF-8"));
            StringBuilder out = new StringBuilder();
            for (byte b : sha.digest(data)) out.append(String.format(Locale.ROOT, "%02x", b & 255));
            return out.toString();
        } catch (java.security.NoSuchAlgorithmException e) { throw new IOException(e); }
    }

    private void save(String id, byte[] data) throws IOException {
        if (blob(id).isFile()) return;
        File part = File.createTempFile("part", null, blobs);
        try (OutputStream out = new FileOutputStream(part)) { out.write(data); }
        if (!part.renameTo(blob(id)) && !blob(id).isFile()) throw new IOException("could not save a file");
    }

    private void write(String release, Map<String, String> files) throws IOException {
        File part = new File(dir, "index.new");
        try (Writer out = new OutputStreamWriter(new FileOutputStream(part), "UTF-8")) {
            out.write(release + "\n");
            for (Map.Entry<String, String> e : files.entrySet()) out.write(e.getValue() + "\t" + e.getKey() + "\n");
        }
        if (!part.renameTo(list)) throw new IOException("could not save the file list");
    }

    private static BufferedReader reader(File f) throws IOException {
        return new BufferedReader(new InputStreamReader(new FileInputStream(f), "UTF-8"));
    }
    private static String encode(String path) throws IOException {
        StringBuilder out = new StringBuilder();
        for (String part : path.split("/"))
            out.append(out.length() > 0 ? "/" : "").append(URLEncoder.encode(part, "UTF-8").replace("+", "%20"));
        return out.toString();
    }
    private static HttpURLConnection open(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(20000);
        c.setReadTimeout(60000);
        c.setRequestProperty("User-Agent", "RetroBowlUltimate");
        return c;
    }
    private static byte[] get(String url, String accept) throws IOException {
        HttpURLConnection c = open(url);
        c.setRequestProperty("Accept", accept);
        try {
            if (c.getResponseCode() != 200) throw new IOException(c.getResponseCode() + " " + url);
            try (InputStream in = c.getInputStream()) { return drain(in); }
        } finally { c.disconnect(); }
    }
    private static byte[] drain(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] b = new byte[65536];
        for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
        return out.toByteArray();
    }

    private static final class Counting extends FilterInputStream {
        private final Progress progress;
        private long total, told;
        Counting(InputStream in, Progress progress) { super(in); this.progress = progress; }
        @Override public int read(byte[] b, int off, int len) throws IOException {
            int n = super.read(b, off, len);
            if (n > 0 && (total += n) - told > 500000 && progress != null) progress.bytes(told = total);
            return n;
        }
    }
}
