package dbm.spike;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.Properties;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;

/**
 * T003 (014), parte con base real: las dos versiones de ojdbc conectan a la misma
 * Oracle (contenedor {@code gvenzl/oracle-free}) desde el mismo proceso, y a la vez.
 *
 * <p>No es parte de la corrida sin base: el script la invoca solo con Oracle arriba y
 * las variables {@code ORACLE_URL}, {@code ORACLE_USER} y {@code ORACLE_PASSWORD}.
 */
class OracleConnectionTest {

    private static final String DRIVER_CLASS = "oracle.jdbc.OracleDriver";
    private static final String PING = "SELECT 1 FROM DUAL";

    /**
     * Conecta con ojdbc 19 y 23 en paralelo, ejecuta una consulta y compara las versiones
     * que cada driver informa de sí mismo.
     *
     * @throws Exception si falla una conexión o falta la configuración del entorno.
     */
    @Test
    void bothVersionsConnectConcurrentlyThroughDriverDirect() throws Exception {
        try (IsolatedDriver old19 = IsolatedDriver.open(OjdbcIsolationTest.jar("jar.ojdbc19"), DRIVER_CLASS);
                IsolatedDriver new23 = IsolatedDriver.open(OjdbcIsolationTest.jar("jar.ojdbc23"), DRIVER_CLASS);
                ExecutorService pool = Executors.newFixedThreadPool(2)) {
            Future<String> f19 = pool.submit(probe(old19));
            Future<String> f23 = pool.submit(probe(new23));
            String v19 = f19.get();
            String v23 = f23.get();
            System.out.println("DRIVER_VERSIONS 19=" + v19 + " 23=" + v23);
            assertTrue(v19.startsWith("19."), v19);
            assertTrue(v23.startsWith("23."), v23);
        }
    }

    /**
     * Arma la tarea que conecta con un driver, consulta y devuelve su versión.
     *
     * @param isolated driver aislado a probar.
     * @return tarea que devuelve {@code getDriverVersion()} tras una consulta exitosa.
     */
    private static Callable<String> probe(IsolatedDriver isolated) {
        return () -> {
            try (Connection c = isolated.driver().connect(env("ORACLE_URL"), credentials());
                    Statement st = c.createStatement();
                    ResultSet rs = st.executeQuery(PING)) {
                assertTrue(rs.next());
                assertEquals(1, rs.getInt(1));
                return c.getMetaData().getDriverVersion();
            }
        };
    }

    /**
     * Arma las credenciales desde el entorno (nunca desde el código).
     *
     * @return propiedades {@code user} y {@code password}.
     */
    private static Properties credentials() {
        Properties props = new Properties();
        props.setProperty("user", env("ORACLE_USER"));
        props.setProperty("password", env("ORACLE_PASSWORD"));
        return props;
    }

    /**
     * Lee una variable de entorno obligatoria.
     *
     * @param name nombre de la variable.
     * @return su valor; falla la prueba si no está definida.
     */
    private static String env(String name) {
        String value = System.getenv(name);
        assertNotNull(value, "falta la variable " + name);
        return value;
    }
}
