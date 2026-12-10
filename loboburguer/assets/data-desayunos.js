/* Loboburguer Restaurant — carta de desayunos.
   Precios tomados de la carta impresa de la mañana (en dólares):
   desayunos, empanadas, pasteles, sándwiches, tequeños, arepas y bebidas.
   Se guarda aparte de las otras cartas: clave __desayunos__ de la misma
   fila del menú cuando se edite desde el panel. */
window.LOBO_MENU_DESAYUNOS = {
  currency: "$",
  restaurant: "Loboburguer Restaurant",
  phone: "0414-9552961",
  instagram: "loboburguer.restaurant",
  sections: [
    {
      id: "desayunos",
      title: "Desayunos",
      blurb: "Para empezar el día, con café o jugo natural.",
      items: [
        { id: "criollo", name: "Desayuno Criollo", price: 5.5, img: "desayuno-criollo", desc: "Arepa, huevo, caraotas, tajadas y queso." },
        { id: "americano", name: "Desayuno Americano", price: 5.5, img: "waffles", desc: "Pan tostado, huevo, tocinetas y jamón." }
      ]
    },
    {
      id: "empanadas",
      title: "Empanadas",
      blurb: "Fritas al momento, con salsa de la casa.",
      items: [
        { id: "sencilla", name: "Empanada Sencilla", price: 1.5, img: "empanada-sencilla", desc: "Pollo · Mechada · Carne molida · Salchicha · Jamón y queso." },
        { id: "especial", name: "Empanada Especial", price: 1.8, img: "empanada-especial", desc: "Gordon Blue de pollo · Gordon Blue de mechada · Gordon Blue de molida · Pabellón." },
        { id: "explosiva", name: "Empanada Explosiva", price: 5, img: "empanada-explosiva", desc: "Carne mechada, pollo o carne molida, con salchicha, jamón y full queso.", tag: "La de la casa" }
      ]
    },
    {
      id: "pasteles",
      title: "Pasteles",
      blurb: "Horneados o fritos, rellenos a elección.",
      items: [
        { id: "pastel", name: "Pastel", sizeLabel: "horneado o frito", price: 1.5, img: "pastel", desc: "Pollo · Mechada · Pollo con vegetales · Jamón con queso crema." }
      ]
    },
    {
      id: "sandwich",
      title: "Sándwiches",
      blurb: "En pan de sándwich, recién hechos.",
      items: [
        { id: "jamon-queso", name: "Jamón y Queso", price: 2.5, img: "sandwich-jamon-queso", desc: "" },
        { id: "jamon-queso-vegetales", name: "Jamón, Queso y Vegetales", price: 3.5, img: "sandwich-vegetales", desc: "" }
      ]
    },
    {
      id: "tequenos-arepas",
      title: "Tequeños y Arepas",
      blurb: "Para picar o completar el desayuno.",
      items: [
        { id: "tequenos", name: "Tequeños", sizeLabel: "5 unidades", price: 3.5, img: "tequenos", desc: "Queso blanco en masa crocante." },
        { id: "arepas", name: "Arepas", sizeLabel: "rellenas con dos contornos", price: 3.5, img: "arepas-fritas", desc: "" }
      ]
    },
    {
      id: "cafe-jugos",
      title: "Café y Jugos",
      blurb: "Café de la casa y jugos naturales.",
      items: [
        { id: "cafe-negro", name: "Café Negro", price: 1.5, img: "cafe", desc: "" },
        { id: "cafe-leche", name: "Café con Leche", price: 2, img: "cafe", desc: "" },
        { id: "avena", name: "Avena", price: 2, img: "avena", desc: "" },
        { id: "fresa", name: "Jugo de Fresa", price: 3, img: "smoothie", desc: "" },
        { id: "papelon", name: "Papelón", price: 1, img: "jugo", desc: "Con limón." },
        { id: "parchita", name: "Parchita", price: 2, img: "jugo-2", desc: "" },
        { id: "nestea", name: "Nestea", price: 2, img: "refresco", desc: "" }
      ]
    },
    {
      id: "refrescos",
      title: "Refrescos, Aguas y Maltas",
      blurb: "Al detal y para llevar.",
      items: [
        { id: "refresco-lata", name: "Refresco", sizeLabel: "lata", price: 1.7, img: "refresco", desc: "" },
        { id: "refresco-350", name: "Refresco", sizeLabel: "350 ml", price: 1.2, img: "refresco", desc: "" },
        { id: "refresco-1l", name: "Refresco", sizeLabel: "1 litro", price: 2, img: "refresco-2", desc: "" },
        { id: "refresco-125", name: "Refresco", sizeLabel: "1,25 litros", price: 2, img: "refresco-3", desc: "" },
        { id: "refresco-15", name: "Refresco", sizeLabel: "1,5 litros", price: 2.5, img: "refresco-4", desc: "" },
        { id: "refresco-2l", name: "Refresco", sizeLabel: "2 litros", price: 3, img: "refresco-2", desc: "" },
        { id: "gatorade", name: "Gatorade", price: 3.5, img: "gatorade", desc: "" },
        { id: "yuky-pak", name: "Yuky Pak", price: 1.5, img: "yuky-pak", desc: "" },
        { id: "yukery-250", name: "Yukery", sizeLabel: "250 ml", price: 2, img: "yukery", desc: "" },
        { id: "yukery-500", name: "Yukery", sizeLabel: "500 ml", price: 3.5, img: "yukery", desc: "" },
        { id: "yukery-15", name: "Yukery", sizeLabel: "1,5 litros", price: 6, img: "yukery", desc: "" },
        { id: "lipton-500", name: "Lipton", sizeLabel: "500 ml", price: 3.5, img: "refresco", desc: "" },
        { id: "lipton-15", name: "Lipton", sizeLabel: "1,5 litros", price: 6, img: "refresco-2", desc: "" },
        { id: "agua-350", name: "Agua", sizeLabel: "350 ml", price: 1, img: "agua", desc: "" },
        { id: "agua-600", name: "Agua", sizeLabel: "600 ml", price: 1.5, img: "agua", desc: "" },
        { id: "agua-15", name: "Agua", sizeLabel: "1,5 litros", price: 3, img: "agua", desc: "" },
        { id: "soda", name: "Soda", price: 2, img: "refresco", desc: "" },
        { id: "malta-desechable", name: "Malta", sizeLabel: "desechable", price: 1.8, img: "malta", desc: "" },
        { id: "malta-retornable", name: "Malta", sizeLabel: "retornable", price: 1.5, img: "malta-2", desc: "" },
        { id: "malta-15", name: "Malta", sizeLabel: "1,5 litros", price: 4.5, img: "malta", desc: "" }
      ]
    }
  ]
};
