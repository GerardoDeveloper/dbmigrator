package dbm.spike;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.ref.WeakReference;
import java.nio.file.Path;
import java.sql.Driver;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.List;
import java.util.Properties;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * T003 (014): dos versiones de {@code ojdbc} (19.x y 23.x) conviven en cargadores aislados
 * dentro de un mismo proceso. No necesita base de datos; la conexión real está en
 * {@link OracleConnectionTest}. Los jars llegan por las propiedades {@code jar.ojdbc19},
 * {@code jar.ojdbc23} y {@code jar.hsqldb} (este último solo como control).
 */
class OjdbcIsolationTest {

    private static final String DRIVER_CLASS = "oracle.jdbc.OracleDriver";
    private static final String HSQLDB_CLASS = "org.hsqldb.jdbc.JDBCDriver";
    private static final String ORACLE_URL = "jdbc:oracle:thin:@//127.0.0.1:1/NOPE";
    private static final int GC_ATTEMPTS = 20;
    private static final int GC_PAUSE_MS = 50;

    private IsolatedDriver old19;
    private IsolatedDriver new23;

    /**
     * Abre los dos drivers, cada uno en su cargador.
     *
     * @throws Exception si falta un jar o no carga el driver.
     */
    @BeforeEach
    void openBoth() throws Exception {
        old19 = IsolatedDriver.open(jar("jar.ojdbc19"), DRIVER_CLASS);
        new23 = IsolatedDriver.open(jar("jar.ojdbc23"), DRIVER_CLASS);
    }

    /**
     * Cierra ambos cargadores aunque la prueba haya fallado a mitad de camino.
     *
     * @throws Exception si algún cargador no cierra.
     */
    @AfterEach
    void closeBoth() throws Exception {
        old19.close();
        new23.close();
    }

    /**
     * Cada cargador define su propia clase {@code OracleDriver}, con su propia versión.
     */
    @Test
    void eachLoaderHasItsOwnDriverClassAndVersion() {
        Driver a = old19.driver();
        Driver b = new23.driver();
        assertEquals(DRIVER_CLASS, a.getClass().getName());
        assertEquals(DRIVER_CLASS, b.getClass().getName());
        assertNotSame(a.getClass(), b.getClass());
        assertSame(old19.loader(), a.getClass().getClassLoader());
        assertSame(new23.loader(), b.getClass().getClassLoader());
        assertEquals(19, a.getMajorVersion());
        assertEquals(23, b.getMajorVersion());
    }

    /**
     * Ninguna clase de ojdbc se filtra al cargador de la aplicación ni al de plataforma,
     * y una instancia de un cargador no es instancia de la clase del otro.
     *
     * @throws Exception si no se puede cargar una clase auxiliar de ojdbc.
     */
    @Test
    void noOjdbcClassLeaksToApplicationOrOtherLoader() throws Exception {
        assertThrows(ClassNotFoundException.class,
                () -> Class.forName("oracle.jdbc.OracleConnection"));
        assertThrows(ClassNotFoundException.class,
                () -> ClassLoader.getPlatformClassLoader().loadClass(DRIVER_CLASS));
        Class<?> classIn19 = old19.loader().loadClass("oracle.jdbc.OracleConnection");
        Class<?> classIn23 = new23.loader().loadClass("oracle.jdbc.OracleConnection");
        assertNotSame(classIn19, classIn23);
        assertSame(old19.loader(), classIn19.getClassLoader());
        assertSame(new23.loader(), classIn23.getClassLoader());
        assertFalse(old19.driver().getClass().isInstance(new23.driver()));
    }

    /**
     * {@code DriverManager} no mezcla los registros: cada cargador ve solo su driver y
     * la aplicación no ve ninguno. Por eso el sidecar usa el {@code Driver} directo.
     *
     * @throws Exception si falla la consulta desde dentro de un cargador.
     */
    @Test
    void driverManagerKeepsRegistrationsApartAndAppUsesDriverDirectly() throws Exception {
        assertEquals(List.of(DRIVER_CLASS), old19.visibleDrivers());
        assertEquals(List.of(DRIVER_CLASS), new23.visibleDrivers());
        assertTrue(DriverManager.drivers()
                .noneMatch(d -> d.getClass().getName().startsWith("oracle.")));
        assertThrows(SQLException.class, () -> DriverManager.getDriver(ORACLE_URL));
        assertTrue(old19.driver().acceptsURL(ORACLE_URL));
        assertTrue(new23.driver().acceptsURL(ORACLE_URL));
    }

    /**
     * Sin base de datos, cada driver falla con su propia {@link SQLException} de red:
     * ningún {@code LinkageError} ni {@code ClassCastException} entre versiones.
     */
    @Test
    void connectWithoutServerFailsCleanlyInEachDriver() {
        Properties props = new Properties();
        props.setProperty("user", "u");
        props.setProperty("password", "p");
        props.setProperty("oracle.net.CONNECT_TIMEOUT", "2000");
        assertThrows(SQLException.class, () -> old19.driver().connect(ORACLE_URL, props));
        assertThrows(SQLException.class, () -> new23.driver().connect(ORACLE_URL, props));
    }

    /**
     * Control del mecanismo: con un driver bien portado (HSQLDB), anular el registro y
     * cerrar el cargador alcanza para que el recolector lo descargue. Si esto falla, el
     * problema es de {@link IsolatedDriver} y no de ojdbc.
     *
     * @throws Exception si no abre o cierra el cargador.
     */
    @Test
    void wellBehavedDriverLoaderIsGarbageCollectedAfterClose() throws Exception {
        assertTrue(collected(openAndClose("jar.hsqldb", HSQLDB_CLASS, true)));
    }

    /**
     * Control negativo: sin anular el registro, {@code DriverManager} retiene el driver y
     * el cargador no se descarga. Demuestra que el paso de anulación hace falta.
     *
     * @throws Exception si no abre el cargador.
     */
    @Test
    void withoutDeregisterDriverManagerPinsTheLoader() throws Exception {
        assertFalse(collected(openAndClose("jar.hsqldb", HSQLDB_CLASS, false)));
    }

    /**
     * Hallazgo del spike: ojdbc 19 y 23 NO se pueden descargar aunque se anule el registro,
     * se desregistre su MBean y se cierre el cargador. Su inicialización estática crea
     * un {@code ExecutorService} de un solo hilo (replay) cuya fábrica de hilos es una clase
     * del propio cargador, y el limpiador del JDK lo retiene: cargador, clases y ejecutor
     * forman un ciclo anclado a una raíz. Consecuencia de diseño: un cargador por jar vive
     * lo que viva el proceso; cambiar de jar exige reiniciar el sidecar. Si una versión
     * futura de ojdbc corrige esto, esta prueba falla y avisa que el diseño puede cambiar.
     *
     * @throws Exception si no abre o cierra un cargador.
     */
    @Test
    void ojdbcPinsItsLoaderEvenAfterCleanClose() throws Exception {
        assertFalse(collected(openAndClose("jar.ojdbc19", DRIVER_CLASS, true)));
        assertFalse(collected(openAndClose("jar.ojdbc23", DRIVER_CLASS, true)));
    }

    /**
     * Abre un cargador adicional, lo cierra (con o sin anular) y devuelve solo una referencia débil.
     *
     * @param jarProperty propiedad con la ruta del jar del driver.
     * @param driverClass clase {@code Driver} dentro del jar.
     * @param deregister  si es {@code true} usa {@code close()}; si no, solo cierra el cargador.
     * @return referencia débil al cargador, la única que sobrevive a la llamada.
     * @throws Exception si no abre el cargador.
     */
    private WeakReference<ClassLoader> openAndClose(String jarProperty, String driverClass,
            boolean deregister) throws Exception {
        IsolatedDriver extra = IsolatedDriver.open(jar(jarProperty), driverClass);
        WeakReference<ClassLoader> ref = new WeakReference<>(extra.loader());
        if (deregister) {
            extra.close();
        } else {
            ((java.net.URLClassLoader) extra.loader()).close();
        }
        return ref;
    }

    /**
     * Fuerza recolecciones hasta que la referencia débil se limpia o se agotan los intentos.
     *
     * @param ref referencia al objeto que se espera ver descargado.
     * @return {@code true} si el objeto fue recolectado.
     * @throws InterruptedException si se interrumpe la espera.
     */
    private static boolean collected(WeakReference<ClassLoader> ref) throws InterruptedException {
        for (int i = 0; i < GC_ATTEMPTS && ref.get() != null; i++) {
            System.gc();
            Thread.sleep(GC_PAUSE_MS);
        }
        return ref.get() == null;
    }

    /**
     * Lee la ruta de un jar desde una propiedad del sistema.
     *
     * @param property nombre de la propiedad ({@code jar.ojdbc19} o {@code jar.ojdbc23}).
     * @return la ruta; falla la prueba si la propiedad no está definida.
     */
    static Path jar(String property) {
        String value = System.getProperty(property);
        assertNotEquals(null, value, "falta -D" + property);
        return Path.of(value);
    }
}
