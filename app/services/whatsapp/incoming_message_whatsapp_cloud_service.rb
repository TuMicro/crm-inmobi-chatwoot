# https://docs.360dialog.com/whatsapp-api/whatsapp-api/media
# https://developers.facebook.com/docs/whatsapp/api/media/

class Whatsapp::IncomingMessageWhatsappCloudService < Whatsapp::IncomingMessageBaseService
  private

  def processed_params
    @processed_params ||= params[:entry].try(:first).try(:[], 'changes').try(:first).try(:[], 'value')
  end

  def download_attachment_file(attachment_payload)
    # [turuta] Si el job ya la descargo antes del cerrojo, se usa esa
    # (Whatsapp::MediaPrefetch). Ver docs/11 del repo crm-inmobi.
    downloaded_file = Whatsapp::MediaPrefetch.take(attachment_payload[:id]) || download_from_meta(attachment_payload)
    return if downloaded_file.nil?

    # WhatsApp Cloud sends the original filename in the payload; preserve it so accented
    # names keep their correct extension instead of relying on the mangled remote metadata.
    filename = attachment_payload[:filename]
    downloaded_file.define_singleton_method(:original_filename) { filename } if filename.present?
    downloaded_file
  end

  def download_from_meta(attachment_payload)
    url_response = HTTParty.get(
      inbox.channel.media_url(attachment_payload[:id]),
      headers: inbox.channel.api_headers
    )

    # This url response will be failure if the access token has expired.
    inbox.channel.authorization_error! if url_response.unauthorized?

    return unless url_response.success?

    Down.download(url_response.parsed_response['url'], headers: inbox.channel.api_headers)
  end
end
