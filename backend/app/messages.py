STAGE_LABELS: dict[str, dict[str, str]] = {
    "en": {
        "sourcing": "Sourcing",
        "purchased": "Purchased",
        "paid": "Paid",
        "awaiting_pickup": "Awaiting pickup",
        "in_transit": "In transit",
        "arrived": "Arrived",
        "customs": "Customs clearance",
        "inspection": "Inspection / homologation",
        "reconditioning": "Reconditioning",
        "listed": "Listed for sale",
        "reserved": "Reserved",
        "sold": "Sold",
        "delivered": "Delivered",
    },
    "de": {
        "sourcing": "Beschaffung",
        "purchased": "Gekauft",
        "paid": "Bezahlt",
        "awaiting_pickup": "Wartet auf Abholung",
        "in_transit": "Unterwegs",
        "arrived": "Angekommen",
        "customs": "Zollabfertigung",
        "inspection": "Prüfung / Homologation",
        "reconditioning": "Aufbereitung",
        "listed": "Zum Verkauf",
        "reserved": "Reserviert",
        "sold": "Verkauft",
        "delivered": "Ausgeliefert",
    },
    "es": {
        "sourcing": "Búsqueda",
        "purchased": "Comprado",
        "paid": "Pagado",
        "awaiting_pickup": "Pendiente de recogida",
        "in_transit": "En tránsito",
        "arrived": "Recibido",
        "customs": "Despacho de aduanas",
        "inspection": "Inspección / homologación",
        "reconditioning": "Reacondicionamiento",
        "listed": "En venta",
        "reserved": "Reservado",
        "sold": "Vendido",
        "delivered": "Entregado",
    },
}

PHASE_LABELS: dict[str, dict[str, str]] = {
    "en": {
        "buying": "Buying",
        "shipping": "Shipping",
        "clearing": "Clearing",
        "preparing": "Preparing",
        "selling": "Selling",
    },
    "de": {
        "buying": "Einkauf",
        "shipping": "Transport",
        "clearing": "Verzollung",
        "preparing": "Vorbereitung",
        "selling": "Verkauf",
    },
    "es": {
        "buying": "Compra",
        "shipping": "Transporte",
        "clearing": "Aduana",
        "preparing": "Preparación",
        "selling": "Venta",
    },
}

MESSAGES: dict[str, tuple[str, str]] = {
    "Check the highlighted fields.": (
        "Prüfen Sie die markierten Felder.",
        "Revise los campos marcados.",
    ),
    "This field is required.": (
        "Dieses Feld ist erforderlich.",
        "Este campo es obligatorio.",
    ),
    "Check this value.": (
        "Prüfen Sie diesen Wert.",
        "Revise este valor.",
    ),
    "AutoFlow only answers requests sent to its own address.": (
        "AutoFlow beantwortet nur Anfragen, die an seine eigene Adresse gerichtet sind.",
        "AutoFlow solo responde a solicitudes dirigidas a su propia dirección.",
    ),
    "Sign in to continue.": (
        "Melden Sie sich an, um fortzufahren.",
        "Inicie sesión para continuar.",
    ),
    "Your sign-in can't be checked right now. Try again in a moment.": (
        "Ihre Anmeldung kann gerade nicht geprüft werden. Versuchen Sie es gleich noch einmal.",
        "Ahora mismo no se puede comprobar su sesión. Inténtelo de nuevo en un momento.",
    ),
    "The copilot can't be reached. Try again in a moment.": (
        "Der Copilot ist nicht erreichbar. Versuchen Sie es gleich noch einmal.",
        "No se puede conectar con el copilot. Inténtelo de nuevo en un momento.",
    ),
    "The copilot isn't set up. Ask the person who manages AutoFlow.": (
        "Der Copilot ist nicht eingerichtet. Wenden Sie sich an die Person, die AutoFlow verwaltet.",
        "El copilot no está configurado. Consulte a la persona que administra AutoFlow.",
    ),
    "Someone else just saved the same thing. Reload the page and try again.": (
        "Jemand anderes hat gerade dasselbe gespeichert. Laden Sie die Seite neu und versuchen Sie es erneut.",
        "Otra persona acaba de guardar lo mismo. Vuelva a cargar la página e inténtelo de nuevo.",
    ),
    "Changes can only be made from AutoFlow itself.": (
        "Änderungen sind nur aus AutoFlow selbst möglich.",
        "Los cambios solo se pueden hacer desde el propio AutoFlow.",
    ),
    "No such API endpoint.": (
        "Diesen API-Endpunkt gibt es nicht.",
        "Ese punto de acceso de la API no existe.",
    ),
    "Car {id} was not found.": (
        "Auto {id} wurde nicht gefunden.",
        "No se encontró el coche {id}.",
    ),
    "Cost {id} was not found.": (
        "Kostenposten {id} wurde nicht gefunden.",
        "No se encontró el coste {id}.",
    ),
    "Customer {id} was not found.": (
        "Kunde {id} wurde nicht gefunden.",
        "No se encontró el cliente {id}.",
    ),
    "Document {id} was not found.": (
        "Dokument {id} wurde nicht gefunden.",
        "No se encontró el documento {id}.",
    ),
    "Lead {id} was not found.": (
        "Interessent {id} wurde nicht gefunden.",
        "No se encontró el interesado {id}.",
    ),
    "Sale {id} was not found.": (
        "Verkauf {id} wurde nicht gefunden.",
        "No se encontró la venta {id}.",
    ),
    "Shipment {id} was not found.": (
        "Sendung {id} wurde nicht gefunden.",
        "No se encontró el envío {id}.",
    ),
    "Supplier {id} was not found.": (
        "Lieferant {id} wurde nicht gefunden.",
        "No se encontró el proveedor {id}.",
    ),
    "Unknown stage {stage}.": (
        "Unbekannte Stufe {stage}.",
        "Etapa desconocida {stage}.",
    ),
    "Unknown stage.": (
        "Unbekannte Stufe.",
        "Etapa desconocida.",
    ),
    "This car is in shipment {reference}. Move the shipment, or remove the car from it first.": (
        "Dieses Auto ist in Sendung {reference}. Verschieben Sie die Sendung oder nehmen Sie das Auto zuerst heraus.",
        "Este coche está en el envío {reference}. Mueva el envío o quite primero el coche de él.",
    ),
    "Add the {fields} before moving to Purchased.": (
        "Ergänzen Sie {fields}, bevor das Auto zu Gekauft wechselt.",
        "Añada {fields} antes de pasar a Comprado.",
    ),
    "VIN": ("FIN", "VIN"),
    "make": ("Marke", "la marca"),
    "model": ("Modell", "el modelo"),
    "year": ("Baujahr", "el año"),
    "supplier": ("Lieferant", "el proveedor"),
    "Add a purchase cost before moving to Paid.": (
        "Erfassen Sie einen Kaufpreis, bevor das Auto zu Bezahlt wechselt.",
        "Añada un coste de compra antes de pasar a Pagado.",
    ),
    "Fill in the reservation (customer, deposit and date) to move to Reserved.": (
        "Füllen Sie die Reservierung aus (Kunde, Anzahlung und Datum), um zu Reserviert zu wechseln.",
        "Complete la reserva (cliente, señal y fecha) para pasar a Reservado.",
    ),
    "Fill in the sale (price, VAT and date) to move to Sold.": (
        "Füllen Sie den Verkauf aus (Preis, MwSt. und Datum), um zu Verkauft zu wechseln.",
        "Complete la venta (precio, IVA y fecha) para pasar a Vendido.",
    ),
    "Set the delivery date to move to Delivered.": (
        "Geben Sie das Lieferdatum an, um zu Ausgeliefert zu wechseln.",
        "Indique la fecha de entrega para pasar a Entregado.",
    ),
    "This car is dropped. Restore it to Sourcing first.": (
        "Dieses Auto ist verworfen. Stellen Sie es zuerst in Beschaffung wieder her.",
        "Este coche está descartado. Restáurelo primero a Búsqueda.",
    ),
    "The car is already in {stage}.": (
        "Das Auto ist bereits in {stage}.",
        "El coche ya está en {stage}.",
    ),
    "A car moves one stage at a time. From {current} it can go to {next} or {back}.": (
        "Ein Auto wechselt immer nur um eine Stufe. Von {current} kann es nach {next} oder {back}.",
        "Un coche avanza de una etapa en una. Desde {current} puede pasar a {next} o a {back}.",
    ),
    "A car moves one stage at a time. From {current} it can go to {target}.": (
        "Ein Auto wechselt immer nur um eine Stufe. Von {current} kann es nach {target}.",
        "Un coche avanza de una etapa en una. Desde {current} puede pasar a {target}.",
    ),
    "Only a reserved or sold car can have its deal cancelled.": (
        "Nur bei einem reservierten oder verkauften Auto kann das Geschäft storniert werden.",
        "Solo se puede cancelar el trato de un coche reservado o vendido.",
    ),
    "This car is already dropped.": (
        "Dieses Auto ist bereits verworfen.",
        "Este coche ya está descartado.",
    ),
    "Only a car in Sourcing can be dropped.": (
        "Nur ein Auto in Beschaffung kann verworfen werden.",
        "Solo se puede descartar un coche en Búsqueda.",
    ),
    "Only a dropped car can be restored.": (
        "Nur ein verworfenes Auto kann wiederhergestellt werden.",
        "Solo se puede restaurar un coche descartado.",
    ),
    "Only a car in Sourcing can be deleted. Other cars are kept for their history.": (
        "Nur ein Auto in Beschaffung kann gelöscht werden. Andere Autos bleiben wegen ihres Verlaufs erhalten.",
        "Solo se puede eliminar un coche en Búsqueda. Los demás se conservan por su historial.",
    ),
    "This car has costs, documents or a sale. It is kept for its history.": (
        "Dieses Auto hat Kosten, Dokumente oder einen Verkauf. Es bleibt wegen seines Verlaufs erhalten.",
        "Este coche tiene costes, documentos o una venta. Se conserva por su historial.",
    ),
    "A shipment can be Awaiting pickup, In transit or Arrived.": (
        "Eine Sendung kann Wartet auf Abholung, Unterwegs oder Angekommen sein.",
        "Un envío puede estar Pendiente de recogida, En tránsito o Recibido.",
    ),
    "Shipment {reference} is already {stage}.": (
        "Sendung {reference} ist bereits {stage}.",
        "El envío {reference} ya está en {stage}.",
    ),
    "A shipment moves one stage at a time.": (
        "Eine Sendung wechselt immer nur um eine Stufe.",
        "Un envío avanza de una etapa en una.",
    ),
    "Shipment {reference} can't move back: a car has already moved on past Arrived.": (
        "Sendung {reference} kann nicht zurück: Ein Auto ist bereits über Angekommen hinaus.",
        "El envío {reference} no puede volver atrás: un coche ya ha pasado de Recibido.",
    ),
    "Every car in shipment {reference} must be in {stage} to move it.": (
        "Jedes Auto in Sendung {reference} muss in {stage} sein, um sie zu verschieben.",
        "Todos los coches del envío {reference} deben estar en {stage} para moverlo.",
    ),
    "Moved with shipment {reference}": (
        "Mit Sendung {reference} bewegt",
        "Movido con el envío {reference}",
    ),
    "Car added": ("Auto hinzugefügt", "Coche añadido"),
    "Restored to Sourcing": ("In Beschaffung wiederhergestellt", "Restaurado a Búsqueda"),
    "Pick a customer.": ("Wählen Sie einen Kunden.", "Elija un cliente."),
    "Pick a customer from the list.": (
        "Wählen Sie einen Kunden aus der Liste.",
        "Elija un cliente de la lista.",
    ),
    "Enter the reservation date.": (
        "Geben Sie das Reservierungsdatum ein.",
        "Introduzca la fecha de reserva.",
    ),
    "Enter the sale date.": ("Geben Sie das Verkaufsdatum ein.", "Introduzca la fecha de venta."),
    "Enter the delivery date.": (
        "Geben Sie das Lieferdatum ein.",
        "Introduzca la fecha de entrega.",
    ),
    "Only a car that is listed for sale can be reserved.": (
        "Nur ein Auto, das zum Verkauf steht, kann reserviert werden.",
        "Solo se puede reservar un coche que esté en venta.",
    ),
    "Only a reserved car can be sold. Reserve it first.": (
        "Nur ein reserviertes Auto kann verkauft werden. Reservieren Sie es zuerst.",
        "Solo se puede vender un coche reservado. Resérvelo primero.",
    ),
    "Enter the VAT on the sale.": (
        "Geben Sie die MwSt. auf den Verkauf ein.",
        "Introduzca el IVA de la venta.",
    ),
    "Enter the VAT amount (0 if none).": (
        "Geben Sie den MwSt.-Betrag ein (0, wenn keine anfällt).",
        "Introduzca el importe del IVA (0 si no hay).",
    ),
    "Check the VAT.": ("Prüfen Sie die MwSt.", "Revise el IVA."),
    "The VAT must be less than the sale price.": (
        "Die MwSt. muss niedriger als der Verkaufspreis sein.",
        "El IVA debe ser menor que el precio de venta.",
    ),
    "Check the sale date.": ("Prüfen Sie das Verkaufsdatum.", "Revise la fecha de venta."),
    "The sale date can't be before the reservation date.": (
        "Das Verkaufsdatum darf nicht vor dem Reservierungsdatum liegen.",
        "La fecha de venta no puede ser anterior a la de reserva.",
    ),
    "Only a sold car can be delivered.": (
        "Nur ein verkauftes Auto kann ausgeliefert werden.",
        "Solo se puede entregar un coche vendido.",
    ),
    "Check the delivery date.": ("Prüfen Sie das Lieferdatum.", "Revise la fecha de entrega."),
    "The delivery date can't be before the sale date.": (
        "Das Lieferdatum darf nicht vor dem Verkaufsdatum liegen.",
        "La fecha de entrega no puede ser anterior a la de venta.",
    ),
    "Enter a reference, for example TR-0142.": (
        "Geben Sie eine Referenz ein, zum Beispiel TR-0142.",
        "Introduzca una referencia, por ejemplo TR-0142.",
    ),
    "Another shipment already has this reference.": (
        "Eine andere Sendung hat bereits diese Referenz.",
        "Otro envío ya tiene esta referencia.",
    ),
    "Pick truck or container.": ("Wählen Sie Lkw oder Container.", "Elija camión o contenedor."),
    "Check the stage.": ("Prüfen Sie die Stufe.", "Revise la etapa."),
    "A new shipment is Awaiting pickup or In transit.": (
        "Eine neue Sendung ist Wartet auf Abholung oder Unterwegs.",
        "Un envío nuevo está Pendiente de recogida o En tránsito.",
    ),
    "Shipment {reference} still has cars. Remove them first.": (
        "Sendung {reference} enthält noch Autos. Nehmen Sie diese zuerst heraus.",
        "El envío {reference} todavía tiene coches. Quítelos primero.",
    ),
    "Shipment {reference} has arrived. Cars can't be added to it now.": (
        "Sendung {reference} ist angekommen. Es können keine Autos mehr hinzugefügt werden.",
        "El envío {reference} ya ha llegado. Ya no se le pueden añadir coches.",
    ),
    "A dropped car can't be added to a shipment.": (
        "Ein verworfenes Auto kann keiner Sendung hinzugefügt werden.",
        "No se puede añadir un coche descartado a un envío.",
    ),
    "The car is in {car_stage} but shipment {reference} is {shipment_stage}. Only cars in the same stage can be added.": (
        "Das Auto ist in {car_stage}, aber Sendung {reference} ist {shipment_stage}. Nur Autos in derselben Stufe können hinzugefügt werden.",
        "El coche está en {car_stage}, pero el envío {reference} está en {shipment_stage}. Solo se pueden añadir coches en la misma etapa.",
    ),
    "The car is already in shipment {reference}.": (
        "Das Auto ist bereits in Sendung {reference}.",
        "El coche ya está en el envío {reference}.",
    ),
    "The car is already in shipment {reference}. Remove it from there first.": (
        "Das Auto ist bereits in Sendung {reference}. Nehmen Sie es dort zuerst heraus.",
        "El coche ya está en el envío {reference}. Quítelo primero de allí.",
    ),
    "That car is not in this shipment.": (
        "Dieses Auto ist nicht in dieser Sendung.",
        "Ese coche no está en este envío.",
    ),
    "Not in this shipment.": ("Nicht in dieser Sendung.", "No está en este envío."),
    "The file is missing from the file storage.": (
        "Die Datei fehlt im Dateispeicher.",
        "Falta el archivo en el almacenamiento de archivos.",
    ),
    "The file storage can't be reached. Try again in a moment.": (
        "Der Dateispeicher ist nicht erreichbar. Versuchen Sie es gleich noch einmal.",
        "No se puede acceder al almacenamiento de archivos. Inténtelo de nuevo en un momento.",
    ),
    "This file type can't be uploaded.": (
        "Dieser Dateityp kann nicht hochgeladen werden.",
        "Este tipo de archivo no se puede subir.",
    ),
    "Upload images, PDFs or office documents.": (
        "Laden Sie Bilder, PDFs oder Office-Dokumente hoch.",
        "Suba imágenes, PDF o documentos de oficina.",
    ),
    "The file is too large.": ("Die Datei ist zu groß.", "El archivo es demasiado grande."),
    "Files can be up to 20 MB.": (
        "Dateien dürfen höchstens 20 MB groß sein.",
        "Los archivos pueden tener hasta 20 MB.",
    ),
    "The file is empty.": ("Die Datei ist leer.", "El archivo está vacío."),
    "Say whether the deposit was kept or refunded.": (
        "Geben Sie an, ob die Anzahlung einbehalten oder erstattet wurde.",
        "Indique si la señal se retuvo o se devolvió.",
    ),
    "Pick kept or refunded.": (
        "Wählen Sie einbehalten oder erstattet.",
        "Elija retenida o devuelta.",
    ),
    "Give a reason for dropping the car.": (
        "Geben Sie einen Grund für das Verwerfen an.",
        "Indique un motivo para descartar el coche.",
    ),
    "Enter a reason.": ("Geben Sie einen Grund ein.", "Introduzca un motivo."),
    "Another car now has this VIN. Change one of them before restoring.": (
        "Ein anderes Auto hat jetzt diese FIN. Ändern Sie eine davon, bevor Sie wiederherstellen.",
        "Otro coche tiene ahora este VIN. Cambie uno de los dos antes de restaurar.",
    ),
    "Another car already has this VIN.": (
        "Ein anderes Auto hat bereits diese FIN.",
        "Otro coche ya tiene este VIN.",
    ),
    "Pick a category.": ("Wählen Sie eine Kategorie.", "Elija una categoría."),
    "Say whether this VAT can be reclaimed.": (
        "Geben Sie an, ob diese MwSt. erstattungsfähig ist.",
        "Indique si este IVA se puede recuperar.",
    ),
    "This car is past Purchased, so it needs a purchase cost. Add another one first.": (
        "Dieses Auto ist über Gekauft hinaus und braucht daher einen Kaufpreis. Erfassen Sie zuerst einen anderen.",
        "Este coche ha pasado de Comprado, así que necesita un coste de compra. Añada otro primero.",
    ),
    "Check the date.": ("Prüfen Sie das Datum.", "Revise la fecha."),
    "Enter a date like 2026-12-21.": (
        "Geben Sie ein Datum wie 2026-12-21 ein.",
        "Introduzca una fecha como 2026-12-21.",
    ),
    "Enter a name.": ("Geben Sie einen Namen ein.", "Introduzca un nombre."),
    "Pick auction, dealer or private.": (
        "Wählen Sie Auktion, Händler oder privat.",
        "Elija subasta, concesionario o particular.",
    ),
    "{name} has cars. A supplier with cars can't be deleted.": (
        "{name} hat Autos. Ein Lieferant mit Autos kann nicht gelöscht werden.",
        "{name} tiene coches. No se puede eliminar un proveedor con coches.",
    ),
    "{name} has leads or purchases. A customer with records can't be deleted.": (
        "{name} hat Interessen oder Käufe. Ein Kunde mit Einträgen kann nicht gelöscht werden.",
        "{name} tiene interesados o compras. No se puede eliminar un cliente con registros.",
    ),
    "Pick a car from the list.": (
        "Wählen Sie ein Auto aus der Liste.",
        "Elija un coche de la lista.",
    ),
    "Pick a status.": ("Wählen Sie einen Status.", "Elija un estado."),
    "{stage}: enter whole days from 1 to 3650, or leave it empty.": (
        "{stage}: Geben Sie ganze Tage von 1 bis 3650 ein oder lassen Sie das Feld leer.",
        "{stage}: introduzca días enteros de 1 a 3650 o déjelo vacío.",
    ),
    "Check the stuck limits.": ("Prüfen Sie die Stufenlimits.", "Revise los límites de etapa."),
    "Check the VIN.": ("Prüfen Sie die FIN.", "Revise el VIN."),
    "A VIN has 17 letters and digits, without I, O or Q.": (
        "Eine FIN hat 17 Buchstaben und Ziffern, ohne I, O oder Q.",
        "Un VIN tiene 17 letras y dígitos, sin I, O ni Q.",
    ),
    "Enter an amount.": ("Geben Sie einen Betrag ein.", "Introduzca un importe."),
    "Check the amount.": ("Prüfen Sie den Betrag.", "Revise el importe."),
    "The amount must be more than 0.": (
        "Der Betrag muss größer als 0 sein.",
        "El importe debe ser mayor que 0.",
    ),
    "Enter a year from {min} to {max}.": (
        "Geben Sie ein Jahr von {min} bis {max} ein.",
        "Introduzca un año de {min} a {max}.",
    ),
    "Mileage can't be negative.": (
        "Der Kilometerstand darf nicht negativ sein.",
        "El kilometraje no puede ser negativo.",
    ),
    "Pick a fuel from the list.": (
        "Wählen Sie einen Kraftstoff aus der Liste.",
        "Elija un combustible de la lista.",
    ),
    "Pick a supplier from the list.": (
        "Wählen Sie einen Lieferanten aus der Liste.",
        "Elija un proveedor de la lista.",
    ),
    "Enter the make.": ("Geben Sie die Marke ein.", "Introduzca la marca."),
    "Enter the model.": ("Geben Sie das Modell ein.", "Introduzca el modelo."),
    "{field} is required once a car is past Sourcing.": (
        "{field} ist erforderlich, sobald ein Auto über Beschaffung hinaus ist.",
        "{field} es obligatorio cuando el coche ha pasado de Búsqueda.",
    ),
    "Make": ("Marke", "La marca"),
    "Model": ("Modell", "El modelo"),
    "Year": ("Baujahr", "El año"),
    "Supplier": ("Lieferant", "El proveedor"),
    "Enter the rate as a number, for example 0.92.": (
        "Geben Sie den Kurs als Zahl ein, zum Beispiel 0,92.",
        "Introduzca el tipo como un número, por ejemplo 0,92.",
    ),
    "The rate must be more than 0.": (
        "Der Kurs muss größer als 0 sein.",
        "El tipo debe ser mayor que 0.",
    ),
    "Use at most 6 decimal places for the rate.": (
        "Verwenden Sie höchstens 6 Nachkommastellen für den Kurs.",
        "Use como máximo 6 decimales para el tipo.",
    ),
    "Enter the USD to EUR rate for this amount.": (
        "Geben Sie den Kurs von USD zu EUR für diesen Betrag ein.",
        "Introduzca el tipo de USD a EUR para este importe.",
    ),
    "Unknown currency {currency}. Use EUR, BAM or USD.": (
        "Unbekannte Währung {currency}. Verwenden Sie EUR, BAM oder USD.",
        "Moneda desconocida {currency}. Use EUR, BAM o USD.",
    ),
    "A USD amount needs its rate.": (
        "Ein USD-Betrag braucht seinen Kurs.",
        "Un importe en USD necesita su tipo.",
    ),
}
