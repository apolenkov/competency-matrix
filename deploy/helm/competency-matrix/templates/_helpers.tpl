{{- define "competency-matrix.labels" -}}
app.kubernetes.io/name: competency-matrix
app.kubernetes.io/instance: {{ .Release.Name | quote }}
{{- end -}}

{{- define "competency-matrix.image" -}}
{{- $repository := required (printf "set %s.repository" .name) .image.repository -}}
{{- if .image.digest -}}
  {{- if not (regexMatch "^sha256:[a-f0-9]{64}$" .image.digest) -}}
    {{- fail (printf "invalid %s.digest" .name) -}}
  {{- end -}}
  {{- printf "%s@%s" $repository .image.digest -}}
{{- else if and (eq .environment "test") (regexMatch "^[a-f0-9]{40}$" (default "" .image.tag)) -}}
  {{- printf "%s:%s" $repository .image.tag -}}
{{- else -}}
  {{- fail (printf "supply %s.digest (test also accepts a full Git SHA tag)" .name) -}}
{{- end -}}
{{- end -}}

{{- define "competency-matrix.podSecurity" -}}
runAsNonRoot: true
runAsUser: 1000
runAsGroup: 1000
seccompProfile:
  type: RuntimeDefault
{{- end -}}

{{- define "competency-matrix.containerSecurity" -}}
allowPrivilegeEscalation: false
capabilities:
  drop: ["ALL"]
{{- end -}}

{{- define "competency-matrix.environment" -}}
- name: APP_MODE
  value: {{ .Values.app.mode | quote }}
- name: APP_URL
  value: {{ .Values.app.url | quote }}
- name: TRUSTED_PROXIES
  value: {{ .Values.app.trustedProxies | quote }}
- name: DATABASE_URL
  valueFrom:
    secretKeyRef:
      name: {{ required "set app.existingSecret" .Values.app.existingSecret | quote }}
      key: DATABASE_URL
{{- range $key := list "FIRST_ADMIN_EMAIL" "SAML_ENTRY_POINT" "SAML_ISSUER" "SAML_IDP_CERT" }}
- name: {{ $key }}
  valueFrom:
    secretKeyRef:
      name: {{ $.Values.app.existingSecret | quote }}
      key: {{ $key }}
      optional: true
{{- end }}
{{- end -}}
