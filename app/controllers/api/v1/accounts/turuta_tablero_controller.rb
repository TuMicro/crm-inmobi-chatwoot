# [turuta] POST /api/v1/accounts/:account_id/turuta_tablero: lo que el
# tablero de leads necesita de los chats cuyos numeros llegan en `ids`, solo
# de los que quien pregunta puede ver (Turuta::Tablero). Lo llama nuestra API
# (GET dashboard-app/tablero) con el token del usuario que mira el tablero.
class Api::V1::Accounts::TurutaTableroController < Api::V1::Accounts::BaseController
  def create
    render json: Turuta::Tablero.new(account: Current.account, user: Current.user, ids: ids).perform
  end

  private

  def ids
    lista = params[:ids]
    return [] unless lista.is_a?(Array)

    lista.filter_map { |valor| Integer(valor.to_s, 10, exception: false) }.uniq
  end
end
