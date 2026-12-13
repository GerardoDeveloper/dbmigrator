package dbm.spike.isolated;

import java.sql.DriverManager;
import java.util.List;
import java.util.function.Supplier;

/**
 * Lista las clases de driver que {@code DriverManager} le muestra al cargador que
 * cargó esta clase. Sirve para probar que cada cargador aislado ve solo su driver.
 */
public final class VisibleDrivers implements Supplier<List<String>> {

    /**
     * Consulta el {@code DriverManager} desde el punto de vista de este cargador.
     *
     * @return nombre de clase y cargador de cada driver visible; vacía si no hay ninguno.
     */
    @Override
    public List<String> get() {
        return DriverManager.drivers()
                .map(driver -> driver.getClass().getName())
                .toList();
    }
}
