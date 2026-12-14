"""Geography of the Meteoradar maps: country outlines, map views and orientation cities.

* outlines - Natural Earth 1:50m (public domain), packed in meteoradar_borders.py.
  One consistent data set for the whole of Europe, so a border shared by two
  countries is the very same line in both and never draws twice.
* views    - what the "country / Europe" template may show: one country as large
  as the slot allows, Central Europe, or the whole of Europe.
* cities   - a short hand-picked list (name in Czech and English, latitude,
  longitude, country, rank 1 = always worth a label .. 4 = only on a local map).
  Names avoid letters the baked font (meteoradar_font.py) does not carry.

Pure stdlib. Web-Mercator "unit" coordinates: x and y in 0..1 over the world.
"""

from __future__ import annotations

import base64
import functools
import json
import math
import zlib

EARTH_CIRCUMFERENCE_KM = 40075.017


def mercator(lat: float, lon: float) -> tuple[float, float]:
    """(x, y) in 0..1, y growing southwards (the tile scheme of the radar)."""
    lat = max(-85.0, min(85.0, float(lat)))
    x = (float(lon) + 180.0) / 360.0
    s = math.sin(math.radians(lat))
    y = 0.5 - math.log((1.0 + s) / (1.0 - s)) / (4.0 * math.pi)
    return x, y


def inverse_mercator(x: float, y: float) -> tuple[float, float]:
    """(lat, lon) of a unit Mercator point."""
    lon = x * 360.0 - 180.0
    lat = math.degrees(math.atan(math.sinh(math.pi * (1.0 - 2.0 * y))))
    return lat, lon


def unit_per_km(lat: float) -> float:
    """Unit Mercator length of one kilometre at this latitude."""
    return 1.0 / (EARTH_CIRCUMFERENCE_KM * max(0.05, math.cos(math.radians(lat))))


@functools.lru_cache(maxsize=1)
def outlines() -> dict[str, tuple[tuple[bool, tuple[tuple[float, float], ...]], ...]]:
    """iso2 -> ((closed, ((x, y) unit Mercator, ...)), ...), largest outline first."""
    from . import meteoradar_borders as _data

    raw = json.loads(zlib.decompress(base64.b64decode("".join(_data._BLOB))).decode("ascii"))
    result: dict[str, tuple[tuple[bool, tuple[tuple[float, float], ...]], ...]] = {}
    for code, rings in raw.items():
        decoded = []
        for flat in rings:
            lon, lat = flat[1], flat[2]
            points = [mercator(lat / 1000.0, lon / 1000.0)]
            for index in range(3, len(flat) - 1, 2):
                lon += flat[index]
                lat += flat[index + 1]
                points.append(mercator(lat / 1000.0, lon / 1000.0))
            decoded.append((bool(flat[0]), tuple(points)))
        result[code] = tuple(decoded)
    return result


# What the country template can show. "iso" views fit that country's mainland;
# "box" views fit a (west, south, east, north) rectangle and stress no country.
VIEWS: dict[str, dict[str, object]] = {
    "cz": {"iso": "cz"},
    "sk": {"iso": "sk"},
    "de": {"iso": "de"},
    "at": {"iso": "at"},
    "pl": {"iso": "pl"},
    "eu": {"box": (5.6, 45.9, 24.4, 55.1)},          # Central Europe (the five countries)
    "europe": {"box": (-10.5, 35.8, 30.5, 59.8)},    # Lisbon .. Kyiv, Athens .. Stockholm
}


def view_key(country: str | None) -> str:
    key = str(country or "cz").lower()
    return key if key in VIEWS else "cz"


def view_box(country: str | None) -> tuple[float, float, float, float]:
    """Unit Mercator (x0, y0, x1, y1) the view has to contain."""
    view = VIEWS[view_key(country)]
    if "box" in view:
        west, south, east, north = view["box"]  # type: ignore[misc]
        x0, y1 = mercator(south, west)
        x1, y0 = mercator(north, east)
        return x0, y0, x1, y1
    closed, points = outlines()[str(view["iso"])][0]
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    return min(xs), min(ys), max(xs), max(ys)


# (Czech name, English name, latitude, longitude, country, rank)
CITIES: tuple[tuple[str, str, float, float, str, int], ...] = (
    # --- Czechia
    ("Praha", "Prague", 50.088, 14.421, "cz", 1),
    ("Brno", "Brno", 49.195, 16.608, "cz", 1),
    ("Ostrava", "Ostrava", 49.835, 18.292, "cz", 1),
    ("Plzeň", "Pilsen", 49.747, 13.378, "cz", 2),
    ("Č. Budějovice", "C. Budejovice", 48.975, 14.474, "cz", 2),
    ("Liberec", "Liberec", 50.767, 15.056, "cz", 2),
    ("Olomouc", "Olomouc", 49.594, 17.251, "cz", 2),
    ("Hradec Králové", "Hradec Kralove", 50.209, 15.833, "cz", 2),
    ("Karlovy Vary", "Karlovy Vary", 50.231, 12.872, "cz", 2),
    ("Jihlava", "Jihlava", 49.396, 15.591, "cz", 2),
    ("Zlín", "Zlin", 49.226, 17.667, "cz", 3),
    ("Ústí n. L.", "Usti n. L.", 50.661, 14.053, "cz", 3),
    ("Pardubice", "Pardubice", 50.038, 15.779, "cz", 3),
    ("Opava", "Opava", 49.939, 17.902, "cz", 4),
    ("Most", "Most", 50.503, 13.636, "cz", 4),
    ("Kladno", "Kladno", 50.147, 14.103, "cz", 4),
    ("Ml. Boleslav", "Ml. Boleslav", 50.411, 14.906, "cz", 4),
    ("Tábor", "Tabor", 49.414, 14.658, "cz", 4),
    ("Znojmo", "Znojmo", 48.856, 16.049, "cz", 4),
    ("Prostějov", "Prostejov", 49.472, 17.111, "cz", 4),
    ("Přerov", "Prerov", 49.455, 17.451, "cz", 4),
    ("Chomutov", "Chomutov", 50.460, 13.418, "cz", 4),
    ("Děčín", "Decin", 50.782, 14.215, "cz", 4),
    ("Teplice", "Teplice", 50.640, 13.825, "cz", 4),
    ("Trutnov", "Trutnov", 50.561, 15.913, "cz", 4),
    ("Cheb", "Cheb", 50.080, 12.374, "cz", 4),
    ("Písek", "Pisek", 49.309, 14.148, "cz", 4),
    ("Kolín", "Kolin", 50.028, 15.200, "cz", 4),
    ("Třebíč", "Trebic", 49.215, 15.882, "cz", 4),
    ("Šumperk", "Sumperk", 49.965, 16.971, "cz", 4),
    ("Frýdek-Místek", "Frydek-Mistek", 49.688, 18.354, "cz", 4),
    ("Uh. Hradiště", "Uh. Hradiste", 49.070, 17.460, "cz", 4),
    ("Hodonín", "Hodonin", 48.849, 17.133, "cz", 4),
    ("Břeclav", "Breclav", 48.759, 16.882, "cz", 4),
    ("Svitavy", "Svitavy", 49.756, 16.468, "cz", 4),
    ("Havl. Brod", "Havl. Brod", 49.607, 15.581, "cz", 4),
    ("Příbram", "Pribram", 49.690, 14.010, "cz", 4),
    ("Klatovy", "Klatovy", 49.396, 13.295, "cz", 4),
    ("Strakonice", "Strakonice", 49.261, 13.902, "cz", 4),
    ("J. Hradec", "J. Hradec", 49.144, 15.003, "cz", 4),
    ("Náchod", "Nachod", 50.417, 16.163, "cz", 4),
    ("Jeseník", "Jesenik", 50.229, 17.205, "cz", 4),
    ("Vsetín", "Vsetin", 49.339, 17.996, "cz", 4),
    ("Kroměříž", "Kromeriz", 49.298, 17.393, "cz", 4),
    ("Žďár n. S.", "Zdar n. S.", 49.563, 15.939, "cz", 4),
    ("Beroun", "Beroun", 49.964, 14.072, "cz", 4),
    ("Mělník", "Melnik", 50.351, 14.474, "cz", 4),
    ("Česká Lípa", "Ceska Lipa", 50.686, 14.538, "cz", 4),
    ("Kutná Hora", "Kutna Hora", 49.948, 15.268, "cz", 4),
    ("Benešov", "Benesov", 49.782, 14.687, "cz", 4),
    ("Rakovník", "Rakovnik", 50.104, 13.733, "cz", 4),
    ("Louny", "Louny", 50.357, 13.797, "cz", 4),
    ("Domažlice", "Domazlice", 49.440, 12.930, "cz", 4),
    ("Prachatice", "Prachatice", 49.013, 13.997, "cz", 4),
    ("Č. Krumlov", "C. Krumlov", 48.811, 14.315, "cz", 4),
    ("Pelhřimov", "Pelhrimov", 49.431, 15.223, "cz", 4),
    ("Blansko", "Blansko", 49.363, 16.644, "cz", 4),
    ("Vyškov", "Vyskov", 49.277, 16.999, "cz", 4),
    ("Karviná", "Karvina", 49.854, 18.542, "cz", 4),
    ("Nový Jičín", "Novy Jicin", 49.594, 18.010, "cz", 4),
    ("Bruntál", "Bruntal", 49.988, 17.465, "cz", 4),
    ("Jičín", "Jicin", 50.437, 15.352, "cz", 4),
    ("Ústí n. O.", "Usti n. O.", 49.974, 16.394, "cz", 4),
    # --- Slovakia
    ("Bratislava", "Bratislava", 48.148, 17.107, "sk", 1),
    ("Košice", "Kosice", 48.716, 21.261, "sk", 1),
    ("Žilina", "Zilina", 49.223, 18.740, "sk", 2),
    ("B. Bystrica", "B. Bystrica", 48.736, 19.146, "sk", 2),
    ("Poprad", "Poprad", 49.059, 20.297, "sk", 2),
    ("Nitra", "Nitra", 48.307, 18.087, "sk", 3),
    ("Prešov", "Presov", 48.998, 21.240, "sk", 3),
    ("Trenčín", "Trencin", 48.894, 18.041, "sk", 3),
    ("Trnava", "Trnava", 48.377, 17.588, "sk", 4),
    ("Martin", "Martin", 49.066, 18.923, "sk", 4),
    ("Zvolen", "Zvolen", 48.577, 19.136, "sk", 4),
    ("Michalovce", "Michalovce", 48.754, 21.919, "sk", 4),
    ("Lučenec", "Lucenec", 48.332, 19.667, "sk", 4),
    ("Nové Zámky", "Nove Zamky", 47.986, 18.162, "sk", 4),
    ("Komárno", "Komarno", 47.763, 18.128, "sk", 4),
    ("Humenné", "Humenne", 48.937, 21.906, "sk", 4),
    ("L. Mikuláš", "L. Mikulas", 49.083, 19.612, "sk", 4),
    ("Prievidza", "Prievidza", 48.774, 18.624, "sk", 4),
    # --- Germany
    ("Berlín", "Berlin", 52.520, 13.405, "de", 1),
    ("Hamburk", "Hamburg", 53.551, 9.994, "de", 1),
    ("Mnichov", "Munich", 48.137, 11.575, "de", 1),
    ("Frankfurt", "Frankfurt", 50.110, 8.682, "de", 1),
    ("Kolín n. R.", "Cologne", 50.938, 6.960, "de", 1),
    ("Drážďany", "Dresden", 51.050, 13.738, "de", 2),
    ("Norimberk", "Nuremberg", 49.452, 11.077, "de", 2),
    ("Stuttgart", "Stuttgart", 48.776, 9.183, "de", 2),
    ("Lipsko", "Leipzig", 51.340, 12.375, "de", 2),
    ("Hannover", "Hanover", 52.375, 9.732, "de", 2),
    ("Brémy", "Bremen", 53.079, 8.802, "de", 3),
    ("Dortmund", "Dortmund", 51.514, 7.465, "de", 3),
    ("Erfurt", "Erfurt", 50.978, 11.029, "de", 3),
    ("Magdeburg", "Magdeburg", 52.131, 11.640, "de", 3),
    ("Rostock", "Rostock", 54.092, 12.099, "de", 3),
    ("Kiel", "Kiel", 54.323, 10.123, "de", 3),
    ("Řezno", "Regensburg", 49.013, 12.102, "de", 3),
    ("Chemnitz", "Chemnitz", 50.828, 12.921, "de", 3),
    ("Kassel", "Kassel", 51.313, 9.480, "de", 3),
    ("Augsburg", "Augsburg", 48.371, 10.898, "de", 4),
    ("Freiburg", "Freiburg", 47.999, 7.842, "de", 3),
    ("Karlsruhe", "Karlsruhe", 49.007, 8.404, "de", 4),
    ("Mannheim", "Mannheim", 49.487, 8.466, "de", 4),
    ("Pasov", "Passau", 48.567, 13.432, "de", 4),
    ("Zhořelec", "Gorlitz", 51.153, 14.988, "de", 4),
    ("Budyšín", "Bautzen", 51.181, 14.424, "de", 4),
    ("Hof", "Hof", 50.313, 11.913, "de", 4),
    ("Bayreuth", "Bayreuth", 49.946, 11.578, "de", 4),
    ("Cvikov", "Zwickau", 50.718, 12.496, "de", 4),
    ("Plavno", "Plauen", 50.495, 12.138, "de", 4),
    ("Weiden", "Weiden", 49.677, 12.156, "de", 4),
    ("Ingolstadt", "Ingolstadt", 48.766, 11.426, "de", 4),
    ("Chotěbuz", "Cottbus", 51.757, 14.329, "de", 4),
    # --- Austria
    ("Vídeň", "Vienna", 48.208, 16.373, "at", 1),
    ("Št. Hradec", "Graz", 47.071, 15.439, "at", 1),
    ("Linec", "Linz", 48.306, 14.286, "at", 2),
    ("Salcburk", "Salzburg", 47.811, 13.055, "at", 2),
    ("Innsbruck", "Innsbruck", 47.269, 11.404, "at", 2),
    ("Klagenfurt", "Klagenfurt", 46.624, 14.308, "at", 2),
    ("Bregenz", "Bregenz", 47.503, 9.747, "at", 3),
    ("Villach", "Villach", 46.611, 13.848, "at", 4),
    ("Wels", "Wels", 48.157, 14.025, "at", 4),
    ("Steyr", "Steyr", 48.039, 14.419, "at", 4),
    ("Kremže", "Krems", 48.410, 15.614, "at", 4),
    ("Wr. Neustadt", "Wr. Neustadt", 47.813, 16.244, "at", 4),
    ("Freistadt", "Freistadt", 48.511, 14.504, "at", 4),
    ("Mistelbach", "Mistelbach", 48.570, 16.577, "at", 4),
    ("Horn", "Horn", 48.665, 15.657, "at", 4),
    ("Zwettl", "Zwettl", 48.603, 15.169, "at", 4),
    ("Leoben", "Leoben", 47.383, 15.094, "at", 4),
    ("Lienz", "Lienz", 46.830, 12.769, "at", 4),
    # --- Poland
    ("Varšava", "Warsaw", 52.230, 21.011, "pl", 1),
    ("Krakov", "Krakow", 50.065, 19.945, "pl", 1),
    ("Vratislav", "Wroclaw", 51.108, 17.038, "pl", 1),
    ("Gdaňsk", "Gdansk", 54.352, 18.647, "pl", 1),
    ("Poznaň", "Poznan", 52.407, 16.930, "pl", 2),
    ("Štětín", "Szczecin", 53.428, 14.553, "pl", 2),
    ("Lodž", "Lodz", 51.759, 19.456, "pl", 2),
    ("Katovice", "Katowice", 50.264, 19.024, "pl", 2),
    ("Lublin", "Lublin", 51.246, 22.568, "pl", 2),
    ("Bialystok", "Bialystok", 53.133, 23.164, "pl", 3),
    ("Bydhošť", "Bydgoszcz", 53.123, 18.008, "pl", 3),
    ("Řešov", "Rzeszow", 50.041, 21.999, "pl", 3),
    ("Čenstochová", "Czestochowa", 50.812, 19.120, "pl", 3),
    ("Kielce", "Kielce", 50.866, 20.629, "pl", 3),
    ("Olštýn", "Olsztyn", 53.778, 20.480, "pl", 3),
    ("Toruň", "Torun", 53.013, 18.598, "pl", 3),
    ("Zelená Hora", "Zielona Gora", 51.936, 15.506, "pl", 3),
    ("Opolí", "Opole", 50.668, 17.923, "pl", 4),
    ("Kladsko", "Klodzko", 50.435, 16.655, "pl", 4),
    ("Jelení Hora", "Jelenia Gora", 50.904, 15.729, "pl", 4),
    ("Valbřich", "Walbrzych", 50.784, 16.284, "pl", 4),
    ("Ratiboř", "Raciborz", 50.092, 18.219, "pl", 4),
    ("Bílsko-Bělá", "Bielsko-Biala", 49.822, 19.047, "pl", 4),
    ("Lehnice", "Legnica", 51.207, 16.155, "pl", 4),
    ("Nový Sadec", "Nowy Sacz", 49.622, 20.697, "pl", 4),
    ("Zakopane", "Zakopane", 49.299, 19.949, "pl", 4),
    # --- the rest of Europe
    ("Paříž", "Paris", 48.857, 2.352, "fr", 1),
    ("Londýn", "London", 51.507, -0.128, "gb", 1),
    ("Řím", "Rome", 41.903, 12.496, "it", 1),
    ("Madrid", "Madrid", 40.417, -3.704, "es", 1),
    ("Budapešť", "Budapest", 47.498, 19.040, "hu", 1),
    ("Kyjev", "Kyiv", 50.450, 30.523, "ua", 1),
    ("Stockholm", "Stockholm", 59.329, 18.069, "se", 1),
    ("Kodaň", "Copenhagen", 55.676, 12.568, "dk", 1),
    ("Amsterdam", "Amsterdam", 52.368, 4.904, "nl", 1),
    ("Brusel", "Brussels", 50.850, 4.352, "be", 1),
    ("Curych", "Zurich", 47.377, 8.540, "ch", 1),
    ("Milán", "Milan", 45.464, 9.190, "it", 1),
    ("Záhřeb", "Zagreb", 45.815, 15.982, "hr", 1),
    ("Bělehrad", "Belgrade", 44.787, 20.449, "rs", 1),
    ("Bukurešť", "Bucharest", 44.427, 26.103, "ro", 1),
    ("Sofie", "Sofia", 42.698, 23.322, "bg", 1),
    ("Athény", "Athens", 37.984, 23.728, "gr", 1),
    ("Lisabon", "Lisbon", 38.722, -9.139, "pt", 1),
    ("Dublin", "Dublin", 53.350, -6.260, "ie", 1),
    ("Oslo", "Oslo", 59.914, 10.752, "no", 1),
    ("Helsinky", "Helsinki", 60.170, 24.938, "fi", 1),
    ("Minsk", "Minsk", 53.900, 27.567, "by", 1),
    ("Vilnius", "Vilnius", 54.687, 25.280, "lt", 1),
    ("Riga", "Riga", 56.949, 24.105, "lv", 1),
    ("Tallinn", "Tallinn", 59.437, 24.754, "ee", 1),
    ("Barcelona", "Barcelona", 41.385, 2.173, "es", 1),
    ("Istanbul", "Istanbul", 41.008, 28.978, "tr", 1),
    ("Lublaň", "Ljubljana", 46.057, 14.506, "si", 2),
    ("Lvov", "Lviv", 49.840, 24.030, "ua", 2),
    ("Užhorod", "Uzhhorod", 48.621, 22.288, "ua", 3),
    ("Debrecín", "Debrecen", 47.532, 21.627, "hu", 3),
    ("Miškovec", "Miskolc", 48.104, 20.791, "hu", 3),
    ("Ráb", "Gyor", 47.687, 17.635, "hu", 4),
    ("Šoproň", "Sopron", 47.685, 16.590, "hu", 4),
    ("Benátky", "Venice", 45.438, 12.327, "it", 2),
    ("Terst", "Trieste", 45.650, 13.777, "it", 3),
    ("Štrasburk", "Strasbourg", 48.573, 7.752, "fr", 2),
    ("Lyon", "Lyon", 45.764, 4.836, "fr", 2),
    ("Marseille", "Marseille", 43.296, 5.370, "fr", 2),
    ("Ženeva", "Geneva", 46.204, 6.143, "ch", 2),
    ("Kaliningrad", "Kaliningrad", 54.710, 20.510, "ru", 2),
    ("Maribor", "Maribor", 46.554, 15.646, "si", 4),
)

# The cities a whole-Europe map labels first (the list above is ordered by country).
EUROPE_FIRST = ("Praha", "Berlín", "Paříž", "Londýn", "Řím", "Madrid", "Varšava", "Vídeň", "Kyjev",
                "Stockholm", "Budapešť", "Bukurešť", "Athény", "Lisabon", "Kodaň", "Mnichov", "Dublin",
                "Oslo", "Bělehrad", "Minsk", "Amsterdam", "Sofie", "Helsinky", "Riga", "Barcelona", "Istanbul")
