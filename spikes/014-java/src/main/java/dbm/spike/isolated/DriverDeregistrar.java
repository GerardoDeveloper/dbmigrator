package dbm.spike.isolated;

import java.sql.Driver;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.List;

/**
 * Anula del {@link DriverManager} los drivers que registró este mismo cargador de clases.
 *
 * <p>Esta clase la carga cada cargador aislado desde su propia copia (el padre es el
 * cargador de plataforma, que no la ve). Eso importa porque {@code DriverManager}
 * solo deja anular un driver a quien lo puede ver: el llamador tiene que venir del
 * mismo cargador que lo definió. Sin este paso el {@code DriverManager} retiene al
 * driver y el cargador nunca se descarga.
 */
public final class DriverDeregistrar implements Runnable {

    /**
     * Anula todos los drivers definidos por el cargador que cargó esta clase.
     *
     * <p>Efectos: modifica la lista global del {@code DriverManager}. Errores: si un
     * driver no se puede anular se relanza como {@link IllegalStateException}, porque
     * dejarlo registrado volvería a fijar el cargador en memoria sin que nadie lo note.
     */
    @Override
    public void run() {
        ClassLoader own = DriverDeregistrar.class.getClassLoader();
        List<Driver> mine = DriverManager.drivers()
                .filter(driver -> driver.getClass().getClassLoader() == own)
                .toList();
        for (Driver driver : mine) {
            try {
                DriverManager.deregisterDriver(driver);
            } catch (SQLException e) {
                throw new IllegalStateException("No se pudo anular " + driver, e);
            }
        }
    }
}
