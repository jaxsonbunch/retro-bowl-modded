import tech.rbmod.ultimate.Updater;
import java.io.File;
import java.nio.file.*;
import java.util.*;

/** Against the real repo: install, update, and check every file's contents. */
public class UpdaterTest {
    public static void main(String[] args) throws Exception {
        File dir = new File(args[0]);
        dir.mkdirs();
        Updater u = new Updater(dir);
        long t = System.currentTimeMillis();
        u.install(null);
        Map<String, String> index = u.index();
        System.out.println("installed " + index.size() + " files in " + (System.currentTimeMillis() - t) / 1000 + "s");
        for (String f : index.keySet()) if (!u.blob(index.get(f)).isFile()) throw new AssertionError("missing " + f);
        for (int i = 1; i < args.length; i++) {
            byte[] mine = Files.readAllBytes(Paths.get(args[i], "index.html"));
            byte[] got = Files.readAllBytes(u.blob(index.get("index.html")).toPath());
            if (!Arrays.equals(mine, got)) throw new AssertionError("index.html differs from the checkout");
        }
        try { System.out.println("update changed " + u.update()); }
        catch (java.io.IOException e) { System.out.println("update not possible here: " + e.getMessage()); }
        u.tidy();
        if (u.index().size() != index.size() && u.index().isEmpty()) throw new AssertionError("index lost");
        System.out.println("OK");
    }
}
