package dbm.spike;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Driver;
import java.sql.SQLException;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Spike T002 (014): carga los cuatro drivers JDBC del sidecar y mide el costo.
 *
 * <p>Imprime una línea {@code RESULT {json}} con el tiempo de carga dentro del
 * proceso y el RSS justo después de cargar y tras un período en reposo. El tiempo
 * de pared del proceso lo mide el script que lo invoca, porque desde adentro no se
 * ve el arranque de la JVM.
 */
public final class LoadDrivers {

    /** Clase del driver y URL de ejemplo que debe aceptar (sin conectar a nada). */
    private static final Map<String, String> DRIVERS = new LinkedHashMap<>();

    static {
        DRIVERS.put("com.ibm.db2.jcc.DB2Driver", "jdbc:db2://localhost:50000/x");
        DRIVERS.put("com.teradata.jdbc.TeraDriver", "jdbc:teradata://localhost/x");
        DRIVERS.put("oracle.jdbc.OracleDriver", "jdbc:oracle:thin:@//localhost:1521/x");
        DRIVERS.put("net.ucanaccess.jdbc.UcanaccessDriver", "jdbc:ucanaccess://x.mdb");
    }

    private LoadDrivers() {
    }

    /**
     * Punto de entrada.
     *
     * @param args {@code [idleMillis] [--no-load]}; {@code idleMillis} es la espera
     *             antes de leer el RSS en reposo (0 si falta); {@code --no-load}
     *             mide solo la JVM vacía como línea base.
     * @throws Exception si un driver no carga o no acepta su URL: el spike debe fallar fuerte.
     */
    public static void main(String[] args) throws Exception {
        long idleMillis = args.length > 0 ? Long.parseLong(args[0]) : 0;
        boolean noLoad = args.length > 1 && "--no-load".equals(args[1]);
        long start = System.nanoTime();
        int loaded = noLoad ? 0 : loadAll();
        long loadMillis = (System.nanoTime() - start) / 1_000_000;
        long rssAfterLoadKb = readStatusKb("VmRSS");
        Thread.sleep(idleMillis);
        System.out.printf("RESULT {\"drivers\":%d,\"loadMs\":%d,\"rssAfterLoadKb\":%d,"
                + "\"rssIdleKb\":%d,\"java\":\"%s\"}%n", loaded, loadMillis, rssAfterLoadKb,
                readStatusKb("VmRSS"), Runtime.version());
    }

    /**
     * Instancia cada driver y verifica que acepte su URL de ejemplo.
     *
     * @return cantidad de drivers cargados.
     * @throws ReflectiveOperationException si la clase no existe o no se puede instanciar.
     * @throws SQLException si el driver rechaza la URL que le corresponde.
     */
    private static int loadAll() throws ReflectiveOperationException, SQLException {
        for (Map.Entry<String, String> entry : DRIVERS.entrySet()) {
            Driver driver = (Driver) Class.forName(entry.getKey())
                    .getDeclaredConstructor().newInstance();
            if (!driver.acceptsURL(entry.getValue())) {
                throw new SQLException(entry.getKey() + " no acepta " + entry.getValue());
            }
        }
        return DRIVERS.size();
    }

    /**
     * Lee un campo en kB de {@code /proc/self/status} (solo Linux).
     *
     * @param field nombre del campo, por ejemplo {@code VmRSS}.
     * @return el valor en kB, o -1 si el campo no existe (otras plataformas).
     */
    private static long readStatusKb(String field) {
        try {
            for (String line : Files.readAllLines(Path.of("/proc/self/status"))) {
                if (line.startsWith(field + ":")) {
                    return Long.parseLong(line.replaceAll("\\D+", ""));
                }
            }
        } catch (IOException e) {
            return -1;
        }
        return -1;
    }
}
