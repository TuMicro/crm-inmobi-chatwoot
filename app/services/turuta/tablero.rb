# [turuta] Lo que el tablero de leads necesita de los chats, de una vez.
#
# El tablero (turuta/TableroPage.vue) ensena los leads en columnas por etapa.
# La etapa, la visita y la propiedad de interes las sabe nuestra API; de aqui
# salen, para cada chat que se le pide, el contacto, quien lo tiene asignado,
# el ultimo mensaje, cuantos mensajes del cliente siguen sin responder, las
# etiquetas y los atributos del contacto. La lista normal de chats lo da de 25
# en 25; el tablero necesita cientos a la vez, y por eso tiene su consulta.
#
# Los permisos son los de la lista de chats: pasa por
# Conversations::PermissionFilterService, asi que un agente solo recibe sus
# chats y los que estan sin asignar (Turuta::OwnConversations) y un
# administrador, todos. Nuestra API llama con el token de quien mira el
# tablero: lo que no puede ver ni siquiera sale de aqui.
#
# "Sin responder" son los mensajes del cliente posteriores a la ultima
# respuesta del equipo (de un asesor, de la IA o una plantilla). Las notas
# privadas no cuentan como respuesta.
class Turuta::Tablero
  ENTRANTE = Message.message_types[:incoming]
  SALIENTES = [Message.message_types[:outgoing], Message.message_types[:template]].freeze
  # Lo que cabe en una tarjeta: el resto del mensaje se lee en el chat.
  TEXTO_MAX = 160
  MAX_IDS = 5000

  def initialize(account:, user:, ids:)
    @account = account
    @user = user
    @ids = Array(ids).first(MAX_IDS)
  end

  def perform
    return { chats: [] } if @ids.empty?

    filas = conversaciones.joins(:contact).left_joins(:assignee).pluck(
      'conversations.id', 'conversations.display_id', 'conversations.contact_id', 'conversations.inbox_id',
      'conversations.assignee_id', 'users.name', 'conversations.cached_label_list', 'conversations.last_activity_at',
      'contacts.name', 'contacts.phone_number', 'contacts.custom_attributes'
    )
    internos = filas.map(&:first)
    ultimos = ultimos_mensajes(internos)
    adjuntos = adjuntos_de(ultimos.values.select { |m| m[:texto].blank? }.map { |m| m[:id] })
    pendientes = ultimos.select { |_, m| m[:entrante] }.keys
    sin_responder = sin_responder_de(pendientes)

    { chats: filas.map { |fila| chat(fila, ultimos[fila.first], adjuntos, sin_responder) } }
  end

  private

  # Los chats pedidos que este usuario puede ver. El numero que usa nuestra
  # API (y la direccion del chat) es el display_id.
  def conversaciones
    Conversations::PermissionFilterService.new(
      @account.conversations.where(display_id: @ids), @user, @account
    ).perform
  end

  # El ultimo mensaje de cada chat que no es una nota privada ni una actividad
  # ("Fulano asigno el chat a..."), por el id interno del chat.
  def ultimos_mensajes(internos)
    return {} if internos.empty?

    mensajes.where(conversation_id: internos, private: false, message_type: [ENTRANTE] + SALIENTES)
            .order(Arel.sql('messages.conversation_id, messages.id DESC'))
            .pluck(Arel.sql('DISTINCT ON (messages.conversation_id) messages.conversation_id'),
                   :id, :content, :message_type, :created_at, :sender_type)
            .to_h do |conversacion, id, contenido, tipo, creado, remitente|
      entrante = tipo == ENTRANTE || tipo.to_s == 'incoming'
      [conversacion, { id: id, texto: contenido.to_s.squish.truncate(TEXTO_MAX), en: creado.to_i, entrante: entrante,
                       de: quien(entrante, remitente) }]
    end
  end

  def quien(entrante, remitente)
    return 'cliente' if entrante

    remitente == 'AgentBot' ? 'ia' : 'asesor'
  end

  # De un mensaje sin texto, que es: una foto, un audio, un video, un archivo.
  def adjuntos_de(mensajes)
    return {} if mensajes.empty?

    Attachment.where(message_id: mensajes).order(:id).pluck(:message_id, :file_type)
              .each_with_object({}) { |(mensaje, tipo), h| h[mensaje] ||= tipo.to_s }
  end

  # Cuantos mensajes del cliente hay despues de la ultima respuesta del
  # equipo. Solo se cuenta en los chats cuyo ultimo mensaje es del cliente: en
  # los demas es cero.
  def sin_responder_de(pendientes)
    return {} if pendientes.empty?

    ultima_salida = mensajes.where(conversation_id: pendientes, private: false, message_type: SALIENTES)
                            .group(:conversation_id).maximum(:id)
    conteo = Hash.new(0)
    mensajes.where(conversation_id: pendientes, message_type: ENTRANTE).pluck(:conversation_id, :id)
            .each { |conversacion, id| conteo[conversacion] += 1 if id > (ultima_salida[conversacion] || 0) }
    conteo
  end

  # Message ordena por fecha por defecto, y aqui estorba: DISTINCT ON exige
  # su propio orden el primero, y con GROUP BY no puede haber otro.
  def mensajes
    Message.unscope(:order)
  end

  def chat(fila, ultimo, adjuntos, sin_responder)
    interno, numero, contacto, bandeja, asignado, asignado_nombre, etiquetas, actividad, nombre, telefono, atributos = fila
    {
      id: numero,
      contacto: contacto,
      nombre: nombre,
      telefono: telefono,
      bandeja: bandeja,
      asignado: asignado,
      asignado_nombre: asignado_nombre,
      etiquetas: etiquetas.to_s.split(',').map(&:strip).reject(&:blank?),
      atributos: atributos.is_a?(Hash) ? atributos : {},
      actividad: actividad&.to_i,
      ultimo: ultimo && { texto: ultimo[:texto], en: ultimo[:en], de: ultimo[:de], adjunto: adjuntos[ultimo[:id]] },
      sin_responder: sin_responder[interno].to_i
    }
  end
end
