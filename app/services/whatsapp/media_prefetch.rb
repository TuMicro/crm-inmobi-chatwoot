# [turuta] Descarga de Meta la foto (o el audio, video, documento o sticker)
# de un WhatsApp entrante ANTES de esperar el cerrojo del contacto.
#
# Las fotos de un album llegan en webhooks separados casi a la vez, y
# Webhooks::WhatsappEventsJob las procesa de una en una (un cerrojo por
# bandeja y contacto, para no crear dos conversaciones). La descarga de Meta
# tarda 1 o 2 segundos por foto y se hacia dentro del cerrojo, asi que en un
# album se sumaban. Asi cada job la baja en paralelo y, dentro del cerrojo,
# Whatsapp::IncomingMessageWhatsappCloudService la recoge con `take`.
#
# Si algo falla aqui no pasa nada: el servicio la descarga como siempre (y es
# el que marca el canal si el token caduco). Ver docs/11 del repo crm-inmobi.
module Whatsapp::MediaPrefetch
  MEDIA_TYPES = %w[image video audio document sticker].freeze
  STORE_KEY = :turuta_whatsapp_media_prefetch

  module_function

  def with_prefetch(channel, params)
    Thread.current[STORE_KEY] = download(channel, params)
    yield
  ensure
    Thread.current[STORE_KEY] = nil
  end

  # El archivo ya descargado para ese id de Meta, si lo hay. Solo una vez.
  def take(media_id)
    store = Thread.current[STORE_KEY]
    return if store.blank? || media_id.blank?

    store.delete(media_id.to_s)
  end

  def download(channel, params)
    return {} unless channel&.provider == 'whatsapp_cloud'

    media_id = incoming_media_id(params)
    return {} if media_id.blank?

    url_response = HTTParty.get(channel.media_url(media_id), headers: channel.api_headers)
    return {} unless url_response.success?

    { media_id.to_s => Down.download(url_response.parsed_response['url'], headers: channel.api_headers) }
  rescue StandardError => e
    Rails.logger.warn("[turuta] MediaPrefetch: no se pudo descargar antes (#{e.class}); se descarga despues")
    {}
  end

  def incoming_media_id(params)
    message = params.dig(:entry, 0, :changes, 0, :value, :messages, 0)
    return if message.blank?

    type = message[:type].to_s
    return unless MEDIA_TYPES.include?(type)

    payload = message[type]
    payload[:id] if payload.is_a?(Hash)
  end
end
