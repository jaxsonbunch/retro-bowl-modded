import tech.rbmod.ultimate.Updater;
import com.sun.net.httpserver.HttpServer;
import java.io.*;
import java.net.InetSocketAddress;
import java.security.MessageDigest;
import java.util.*;
import java.util.zip.*;

/** A pretend GitHub: first install, a new release, and a damaged download. */
public class UpdateOfflineTest {
    static final Map<String, byte[]> served = new HashMap<String, byte[]>();
    static String id(String s) throws Exception {
        byte[] d = s.getBytes("UTF-8");
        MessageDigest m = MessageDigest.getInstance("SHA-1");
        m.update(("blob " + d.length + "\0").getBytes("UTF-8"));
        StringBuilder o = new StringBuilder();
        for (byte b : m.digest(d)) o.append(String.format("%02x", b & 255));
        return o.toString();
    }
    static void release(String head, String page, String script, String scriptSent) throws Exception {
        String r = "/raw/" + head + "/retro-bowl-ultimate/game/";
        served.put("/api/commits/main", head.getBytes("UTF-8"));
        served.put("/api/git/trees/" + head, ("{\"sha\":\"x\",\"tree\":["
            + "{\"path\":\"retro-bowl-ultimate/game/index.html\",\"mode\":\"100644\",\"type\":\"blob\",\"sha\":\"" + id(page) + "\"},"
            + "{\"path\":\"retro-bowl-ultimate/game/js/a b.js\",\"mode\":\"100644\",\"type\":\"blob\",\"sha\":\"" + id(script) + "\"}],"
            + "\"truncated\":false}").getBytes("UTF-8"));
        served.put(r + "index.html", page.getBytes("UTF-8"));
        served.put(r + "js/a b.js", scriptSent.getBytes("UTF-8"));
    }
    static String read(Updater u, String f) throws Exception {
        try (BufferedReader in = new BufferedReader(new FileReader(u.blob(u.index().get(f))))) { return in.readLine(); }
    }
    static void check(boolean ok, String what) { if (!ok) throw new AssertionError(what); System.out.println("ok  " + what); }

    public static void main(String[] args) throws Exception {
        ByteArrayOutputStream zipped = new ByteArrayOutputStream();
        try (ZipOutputStream z = new ZipOutputStream(zipped)) {
            for (String[] f : new String[][] {{"index.html", "page1"}, {"js/a b.js", "code1"}, {"game-packs/x", "skip"}}) {
                z.putNextEntry(new ZipEntry("repo-main/retro-bowl-ultimate/game/" + f[0]));
                z.write(f[1].getBytes("UTF-8"));
            }
        }
        served.put("/zip", zipped.toByteArray());
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", x -> {
            byte[] body = served.get(x.getRequestURI().getPath());
            x.sendResponseHeaders(body == null ? 404 : 200, body == null ? -1 : body.length);
            if (body != null) x.getResponseBody().write(body);
            x.close();
        });
        server.start();
        String base = "http://127.0.0.1:" + server.getAddress().getPort();
        Updater.zipUrl = base + "/zip";
        Updater.apiUrl = base + "/api";
        Updater.rawUrl = base + "/raw";
        File dir = new File(args[0]);
        dir.mkdirs();
        Updater u = new Updater(dir);
        u.install(null);
        check(u.index().size() == 2 && read(u, "js/a b.js").equals("code1"), "first install unpacks the game only");
        String v2 = "2222222222222222222222222222222222222222", v3 = "3333333333333333333333333333333333333333";
        release(v2, "page1", "code2", "code2");
        check(u.update() == 1 && read(u, "js/a b.js").equals("code2"), "a new release downloads only what changed");
        check(u.update() == 0, "same release does nothing");
        release(v3, "page3", "code3", "garbage");
        boolean failed = false;
        try { u.update(); } catch (IOException e) { failed = true; }
        check(failed && read(u, "js/a b.js").equals("code2") && read(u, "index.html").equals("page1"), "a damaged download keeps the old game");
        u.tidy();
        check(new File(dir, "blobs").list().length == 2, "old files are removed");
        server.stop(0);
        served.clear();
        failed = false;
        try { u.update(); } catch (IOException e) { failed = true; }
        check(failed && u.installed() && read(u, "index.html").equals("page1"), "offline keeps playing the installed game");
    }
}
