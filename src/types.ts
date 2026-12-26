import type { OwnerLink, Proposal, TrackingLogEntry, Visit } from './lib/propertyTracking'
export type PropertyStatus =
  | 'CRIADO'
  | 'PUBLICADO'
  | 'PAUSADO'
  | 'VENDIDO'
  | 'ALUGADO'

export type Purpose = 'VENDA' | 'ALUGUEL' | 'AMBOS'

export type WatermarkPosition = 'top_left' | 'top_right' | 'center' | 'bottom_left' | 'bottom_right'

export interface Captor {
  id: string
  name: string
  photo_url: string | null
  phone: string | null
  whatsapp: string | null
  email: string | null
  description: string | null
  active: boolean
}

export interface PropertyStatusHistory {
  id: string
  property_id: string
  from_status: PropertyStatus | null
  to_status: PropertyStatus
  changed_by: string | null
  changed_at: string
  changed_by_name?: string | null
}

export interface Broker {
  id: string
  name: string
  photo_url: string | null
  phone: string | null
  whatsapp: string | null
  email: string | null
  description: string | null
  active: boolean
}

export type PublicCaptor = Pick<Captor, 'id' | 'name' | 'photo_url' | 'phone' | 'whatsapp' | 'active'>

export interface Property {
  id: string
  code: string
  title: string
  type: string
  dfimoveis_type?: string | null
  dfimoveis_subtype?: string | null
  olx_property_type?: string | null
  purpose: Purpose
  status: PropertyStatus
  captor_id: string | null
  /** Imobiliária ou corretor autônomo dono do imóvel (SaaS). O banco preenche ao cadastrar. */
  organizacao_id?: string
  broker_id: string | null
  zip_code: string | null
  state: string
  city: string
  neighborhood: string
  address: string | null
  number: string | null
  complement: string | null
  sale_price: number | null
  rent_price: number | null
  condo_fee: number | null
  property_tax: number | null
  tax_frequency: string | null
  total_area: number | null
  private_area: number | null
  land_area?: number | null
  bedrooms: number
  suites: number
  bathrooms: number
  parking_spaces: number
  floor: number | null
  construction_year: number | null
  furnished: boolean
  financing: boolean
  trade: boolean
  features: string[]
  owner_name?: string | null
  owner_phone?: string | null
  living_rooms?: number | null
  social_balcony?: boolean
  infrastructure?: string[]
  service_areas?: string[]
  leisure_areas?: string[]
  intimate_features?: string[]
  closets?: string[]
  floor_types?: string[]
  description: string
  featured: boolean
  exclusive?: boolean
  show_watermark?: boolean
  watermark_position?: WatermarkPosition
  watermark_transparency?: number
  created_at: string
  updated_at?: string
  captor?: PublicCaptor | null
  broker?: PublicCaptor | null
  property_images?: PropertyImage[]
  property_videos?: PropertyVideo[]
  property_links?: PropertyLink[]
  status_history?: PropertyStatusHistory[]
  integrations?: PropertyIntegration[]
  kenlo?: KenloListingLink | null
}

/** Vínculo de um imóvel importado do Kenlo (tabela kenlo_listings). */
export interface KenloListingLink {
  listing_id: string
  property_id: string | null
  property_code: string | null
  removed_at: string | null
  synced_at: string
}

export interface KenloSyncRun {
  id: number
  trigger: 'manual' | 'cron'
  status: 'running' | 'success' | 'error'
  started_at: string
  finished_at: string | null
  listings_found: number | null
  created_count: number
  updated_count: number
  unchanged_count: number
  paused_count: number
  republished_count: number
  skipped_count: number
  error: string | null
}

export interface PropertyImage {
  id: string
  property_id: string
  url: string
  display_order: number
  is_cover: boolean
}

export interface PropertyVideo {
  id: string
  property_id: string
  url: string
  display_order: number
}

export interface PropertyLink {
  id: string
  property_id: string
  name: string
  url: string
  image_url: string | null
  is_public: boolean
  display_order: number
}

export interface SiteSettings {
  id: boolean
  company_name: string
  whatsapp: string
  contact_email: string
  instagram_url: string
  logo_url?: string | null
}

export interface PropertyInquiryInput {
  propertyId: string
  name: string
  email: string
  whatsapp: string
  honeypot: string
}

export type PropertyInteractionType = 'contact_received' | 'email_sent' | 'whatsapp_click' | 'visit_requested' | 'visit_completed'
export type PropertyInteractionSource = 'property_inquiry' | 'public_property_page' | 'admin_panel'

export interface PropertyInteraction {
  id: string
  property_id: string | null
  property_code: string
  property_title: string
  property_neighborhood: string
  property_city: string
  property_state: string
  property_type: string
  property_purpose: Purpose
  property_status: PropertyStatus
  property_captor_id: string | null
  property_captor_name: string | null
  property_created_at: string
  property_broker_id?: string | null
  property_broker_name?: string | null
  interested_name: string | null
  interested_email: string | null
  interested_phone: string | null
  interaction_type: PropertyInteractionType
  interaction_source?: PropertyInteractionSource
  /** Origem real da visita (ex.: youtube), quando o link tinha ?origem=. */
  visit_origin?: string | null
  occurred_at: string
  status: string | null
  created_at: string
}

export interface PropertyIntegration {
  id: string
  imovel_id: string
  portal: IntegrationPortal
  ativo: boolean
  nivel_destaque: PortalHighlightLevel
  codigo_externo: string | null
  criado_em: string
  atualizado_em: string
}

export type IntegrationPortal = 'olx' | 'wimoveis' | 'dfimoveis'

export type PortalHighlightLevel = 'basico' | 'destaque' | 'super_destaque'

export interface PropertyInput {
  code: string
  title: string
  type: string
  dfimoveis_type: string | null
  dfimoveis_subtype: string | null
  olx_property_type?: string | null
  purpose: Purpose
  status: PropertyStatus
  captor_id: string | null
  /** Imobiliária ou corretor autônomo dono do imóvel (SaaS). O banco preenche ao cadastrar. */
  organizacao_id?: string
  broker_id: string | null
  zip_code: string | null
  state: string
  city: string
  neighborhood: string
  address: string | null
  number: string | null
  complement: string | null
  sale_price: number | null
  rent_price: number | null
  condo_fee: number | null
  property_tax: number | null
  tax_frequency: string | null
  total_area: number | null
  private_area: number | null
  land_area: number | null
  bedrooms: number
  suites: number
  bathrooms: number
  parking_spaces: number
  floor: number | null
  construction_year: number | null
  furnished: boolean
  financing: boolean
  trade: boolean
  features: string[]
  owner_name: string | null
  owner_phone: string | null
  living_rooms: number | null
  social_balcony: boolean
  infrastructure: string[]
  service_areas: string[]
  leisure_areas: string[]
  intimate_features: string[]
  closets: string[]
  floor_types: string[]
  description: string
  featured: boolean
  exclusive: boolean
  show_watermark: boolean
  watermark_position: WatermarkPosition
  watermark_transparency: number
}

export interface DbTable<Row, Insert = Partial<Row>, Update = Partial<Row>> {
  Row: Row & Record<string, unknown>
  Insert: Insert & Record<string, unknown>
  Update: Update & Record<string, unknown>
  Relationships: []
}

export type PublishingPlatform = 'youtube' | 'instagram'
export type PublishingChannelStatus = 'conectado' | 'desconectado' | 'expirado' | 'erro'
export type PublicationStatus = 'aguardando' | 'processando' | 'publicada' | 'falha'

/** Vídeo de um perfil conectado (Instagram ou YouTube) com os indicadores que a API devolveu. Só o servidor grava. */
export interface SocialMediaItem {
  id: string
  platform: PublishingPlatform
  channel_id: string
  external_id: string
  media_type: string | null
  title: string | null
  thumbnail_url: string | null
  permalink: string | null
  published_at: string | null
  metrics: Partial<Record<'views' | 'reach' | 'likes' | 'comments' | 'shares' | 'saved' | 'total_interactions', number>>
  error_message: string | null
  synced_at: string
}

/** Última atualização e números gerais de um perfil. */
export interface SocialChannelSync {
  channel_id: string
  synced_at: string | null
  status: 'ok' | 'parcial' | 'erro'
  error_message: string | null
  account_metrics: Partial<Record<'followers' | 'posts' | 'subscribers' | 'views' | 'videos', number>>
}

/** Canal de publicação externo (YouTube, Instagram...). As credenciais ficam em outra tabela, só no servidor. */
export interface PublishingChannel {
  id: string
  name: string
  platform: PublishingPlatform
  external_account_id: string | null
  account_name: string | null
  status: PublishingChannelStatus
  settings: Record<string, unknown>
  created_at: string
  updated_at: string
}

/** Publicação de um imóvel em um canal (histórico). */
export interface PropertyPublication {
  id: string
  /** null enquanto o imóvel ainda não foi salvo (usa reserved_property_id). */
  property_id: string | null
  reserved_property_id: string | null
  channel_id: string
  status: PublicationStatus
  media_path: string | null
  media_name: string | null
  media_size: number | null
  media_duration: number | null
  caption: string | null
  container_id: string | null
  external_media_id: string | null
  permalink: string | null
  error_message: string | null
  attempts: number
  next_check_at: string | null
  requested_at: string
  published_at: string | null
  updated_at: string
}

export interface Database {
  public: {
    Tables: {
      properties: DbTable<Property, Partial<Property> & Pick<Property, 'title' | 'type' | 'purpose' | 'status' | 'state' | 'city' | 'neighborhood'> & { code?: string }>
      captors: DbTable<Captor, Partial<Captor> & Pick<Captor, 'name'>>
      brokers: DbTable<Broker, Partial<Broker> & Pick<Broker, 'name'>>
      property_images: DbTable<PropertyImage, Partial<PropertyImage> & Pick<PropertyImage, 'property_id' | 'url'>>
      property_videos: DbTable<PropertyVideo, Partial<PropertyVideo> & Pick<PropertyVideo, 'property_id' | 'url'>>
      property_links: DbTable<PropertyLink, Partial<PropertyLink> & Pick<PropertyLink, 'property_id' | 'name' | 'url'>>
      property_status_history: DbTable<PropertyStatusHistory>
      property_interactions: DbTable<PropertyInteraction, Partial<PropertyInteraction> & Pick<PropertyInteraction, 'property_code' | 'property_title' | 'property_neighborhood' | 'property_city' | 'property_state' | 'property_type' | 'property_purpose' | 'property_status' | 'property_created_at' | 'interested_name' | 'interested_email' | 'interested_phone' | 'interaction_type'>>
      imovel_integracoes: DbTable<PropertyIntegration, Partial<PropertyIntegration> & Pick<PropertyIntegration, 'imovel_id' | 'portal'>>
      portal_configurations: DbTable<{ portal: IntegrationPortal; customer_code: string; contact_email: string; updated_at: string }, Partial<{ portal: IntegrationPortal; customer_code: string; contact_email: string; updated_at: string }> & { portal: IntegrationPortal }>
      kenlo_listings: DbTable<KenloListingLink>
      kenlo_sync_runs: DbTable<KenloSyncRun>
      profiles: DbTable<{ id: string; role: string; full_name: string | null }>
      site_settings: DbTable<SiteSettings>
      publishing_channels: DbTable<PublishingChannel>
      property_publications: DbTable<PropertyPublication>
      social_media_items: DbTable<SocialMediaItem>
      social_channel_sync: DbTable<SocialChannelSync>
      social_media_metric_history: DbTable<{ item_id: string; captured_on: string; metrics: Record<string, number> }>
      youtube_video_metrics: DbTable<{ video_id: string; comments: unknown; synced_at: string } & Record<string, string | number | boolean | null | unknown>>
      avaliacoes_mercadologicas: DbTable<{ id: string; numero: number; origem: string; descricao: string; resultado: unknown; valor_mercado: number; quantidade_comparaveis: number; qualidade: string; criado_por_nome: string; criado_em: string }>
      imovel_propostas: DbTable<Proposal, Partial<Proposal> & Pick<Proposal, 'imovel_id' | 'recebida_em' | 'interessado' | 'valor'>>
      imovel_visitas: DbTable<Visit, Partial<Visit> & Pick<Visit, 'imovel_id' | 'visitada_em' | 'interessado'>>
      imovel_links_proprietario: DbTable<OwnerLink & { imovel_id: string; revogado_em: string | null }>
      imovel_acompanhamento_historico: DbTable<TrackingLogEntry & { imovel_id: string }>
    }
    Views: {
      public_properties: DbTable<Property>
      public_captors: DbTable<Pick<Captor, 'id' | 'name' | 'photo_url' | 'phone' | 'whatsapp' | 'active'>>
      public_brokers: DbTable<Pick<Broker, 'id' | 'name' | 'photo_url' | 'phone' | 'whatsapp' | 'active'>>
      public_site_settings: DbTable<SiteSettings>
    }
    Functions: {
      registrar_pesquisa: { Args: { p_dados: object }; Returns: undefined }
      registrar_acesso: { Args: { p_dados: object }; Returns: undefined }
      metricas_site: { Args: { p_inicio: string; p_fim: string; p_equipe: boolean }; Returns: unknown }
      registrar_visualizacao: { Args: { p_imovel: string; p_sessao: string; p_origem: string | null; p_dispositivo: string | null }; Returns: undefined }
      historico_precos_imoveis: { Args: { p_ids: string[]; p_finalidade: string }; Returns: unknown[] }
      historico_tendencias: { Args: Record<string, unknown>; Returns: Record<string, unknown> }
      opcoes_avaliacao: { Args: Record<string, never>; Returns: Record<string, unknown> }
      buscar_imoveis_avaliacao: { Args: { p_termo: string }; Returns: unknown[] }
      avaliar_imovel: { Args: { p_dados: object }; Returns: Record<string, unknown> }
      salvar_avaliacao: { Args: { p_dados: object }; Returns: Record<string, unknown> }
      acompanhamento_admin: { Args: { p_imovel: string; p_de: string | null; p_ate: string | null }; Returns: unknown }
      acompanhamento_proprietario: { Args: { p_token: string }; Returns: unknown }
      gerar_link_acompanhamento: { Args: { p_imovel: string }; Returns: unknown }
      inteligencia_imobiliaria: {
        Args: {
          p_regiao?: string | null
          p_bairro?: string | null
          p_tipo?: string | null
          p_finalidade?: string | null
          p_status?: string | null
          p_de?: string | null
          p_ate?: string | null
          p_valores?: string
          p_base_area?: string
        }
        Returns: Record<string, unknown>
      }
      youtube_connection_status: {
        Args: Record<string, never>
        Returns: Array<{ channel_title: string; connected_at: string }>
      }
      youtube_channels_status: {
        Args: Record<string, never>
        Returns: Array<{ channel_id: string; channel_title: string; is_default: boolean; connected_at: string }>
      }
      move_team_member: {
        Args: {
          p_from_kind: string
          p_to_kind: string
          p_member_id: string
          p_name: string
          p_photo_url: string | null
          p_phone: string | null
          p_whatsapp: string | null
          p_email: string | null
          p_description: string | null
          p_active: boolean
        }
        Returns: undefined
      }
      minha_organizacao: {
        Args: Record<string, never>
        Returns: Record<string, unknown> | null
      }
      membros_da_organizacao: {
        Args: Record<string, never>
        Returns: Record<string, unknown>[]
      }
      alterar_papel_membro: {
        Args: { p_user: string; p_papel: string }
        Returns: undefined
      }
      remover_membro: {
        Args: { p_user: string }
        Returns: undefined
      }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
