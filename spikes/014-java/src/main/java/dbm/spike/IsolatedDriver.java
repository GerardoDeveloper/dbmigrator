package dbm.spike;

import dbm.spike.isolated.DriverDeregistrar;
import dbm.spike.isolated.VisibleDrivers;
import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.file.Path;
import java.sql.Driver;
import java.util.List;
import java.util.function.Supplier;
import javax.management.JMException;
import javax.management.MBeanServer;
import javax.management.ObjectName;

/**
 * Un driver JDBC cargado en su propio {@link URLClassLoader}, aislado del resto del proceso.
 *
 * <p>Por qué así: el padre del cargador es el cargador de plataforma (ve {@code java.sql}
 * pero no el classpath de la aplicación), de modo que el driver no puede ver ni pisar
 * clases de la aplicación ni de otro driver. La aplicación solo toca el driver a través
 * de la interfaz {@link Driver}, que viene del JDK y es la única clase compartida.
 */
public final class IsolatedDriver implements AutoCloseable {

    private static final String BRIDGE_PACKAGE = "dbm.spike.isolated.";
    /** Dominio y tipo del MBean que ojdbc registra en el servidor de la plataforma al cargarse. */
    private static final String OJDBC_MBEAN_PREFIX = "com.oracle.jdbc:type=diagnosability,name=";

    private final URLClassLoader loader;
    private final Driver driver;

    private IsolatedDriver(URLClassLoader loader, Driver driver) {
        this.loader = loader;
        this.driver = driver;
    }

    /**
     * Abre un cargador aislado con el jar del driver y crea una instancia del driver.
     *
     * @param driverJar   jar del driver (por ejemplo {@code ojdbc8-19.28.0.0.jar}).
     * @param driverClass nombre completo de la clase {@link Driver} dentro del jar.
     * @return el driver ya cargado; hay que cerrarlo para liberar el cargador.
     * @throws IOException                 si no se puede armar la URL del jar.
     * @throws ReflectiveOperationException si la clase no existe o no es instanciable.
     */
    public static IsolatedDriver open(Path driverJar, String driverClass)
            throws IOException, ReflectiveOperationException {
        URL[] urls = {driverJar.toUri().toURL(), bridgeLocation()};
        URLClassLoader loader = new URLClassLoader(urls, ClassLoader.getPlatformClassLoader());
        Driver driver = (Driver) Class.forName(driverClass, true, loader)
                .getDeclaredConstructor().newInstance();
        return new IsolatedDriver(loader, driver);
    }

    /**
     * Devuelve el driver para usarlo directo (sin pasar por {@code DriverManager}).
     *
     * @return la instancia creada dentro del cargador aislado.
     */
    public Driver driver() {
        return driver;
    }

    /**
     * Devuelve el cargador aislado, para las pruebas que verifican identidad de clases.
     *
     * @return el cargador que define las clases del driver.
     */
    public ClassLoader loader() {
        return loader;
    }

    /**
     * Pregunta qué drivers ve {@code DriverManager} desde dentro de este cargador.
     *
     * @return nombres de clase de los drivers visibles para este cargador.
     * @throws ReflectiveOperationException si no se puede instanciar el ayudante.
     */
    @SuppressWarnings("unchecked")
    public List<String> visibleDrivers() throws ReflectiveOperationException {
        return (List<String>) ((Supplier<?>) bridge("VisibleDrivers")).get();
    }

    /**
     * Anula los drivers de este cargador en {@code DriverManager} y cierra el cargador.
     *
     * <p>Efectos: el {@code DriverManager} deja de retener al driver, se desregistra el
     * MBean de diagnóstico que ojdbc deja en el servidor JMX de la plataforma (otra raíz
     * que fija el cargador en memoria) y se liberan los jars abiertos. Después de cerrar,
     * el cargador queda elegible para el recolector.
     *
     * @throws IOException si el cargador no puede cerrar sus jars.
     */
    @Override
    public void close() throws IOException {
        try {
            ((Runnable) bridge("DriverDeregistrar")).run();
            unregisterDiagnosabilityMBean();
        } catch (ReflectiveOperationException | JMException e) {
            throw new IllegalStateException("No se pudo liberar el driver", e);
        } finally {
            loader.close();
        }
    }

    /**
     * Desregistra el MBean que ojdbc nombró con el {@code toString()} de este cargador.
     *
     * <p>Se consulta antes de desregistrar: drivers que no son de Oracle no dejan MBean,
     * y eso es normal, no un error que haya que tragar.
     *
     * @throws JMException si el servidor JMX rechaza la consulta o el desregistro.
     */
    private void unregisterDiagnosabilityMBean() throws JMException {
        MBeanServer server = ManagementFactory.getPlatformMBeanServer();
        ObjectName name = new ObjectName(OJDBC_MBEAN_PREFIX + ObjectName.quote(loader.toString()));
        ObjectName unquoted = new ObjectName(OJDBC_MBEAN_PREFIX + loader);
        for (ObjectName candidate : new ObjectName[] {name, unquoted}) {
            if (server.isRegistered(candidate)) {
                server.unregisterMBean(candidate);
            }
        }
    }

    /**
     * Carga y crea una clase ayudante desde este mismo cargador (no desde el de la app).
     *
     * @param simpleName nombre simple de la clase dentro de {@code dbm.spike.isolated}.
     * @return una instancia definida por el cargador aislado.
     * @throws ReflectiveOperationException si la clase no se encuentra o falla al crearse.
     */
    private Object bridge(String simpleName) throws ReflectiveOperationException {
        return Class.forName(BRIDGE_PACKAGE + simpleName, true, loader)
                .getDeclaredConstructor().newInstance();
    }

    /**
     * Ubica la raíz de clases que contiene los ayudantes, para ponerla en la URL del cargador.
     *
     * @return URL del directorio o jar de donde salen las clases de este spike.
     */
    private static URL bridgeLocation() {
        return DriverDeregistrar.class.getProtectionDomain().getCodeSource().getLocation();
    }
}
