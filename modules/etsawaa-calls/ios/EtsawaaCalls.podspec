Pod::Spec.new do |s|
  s.name           = 'EtsawaaCalls'
  s.version        = '1.0.0'
  s.summary        = 'Call rings and notices for the Etsawaa app'
  s.description    = 'Call rings and notices for the Etsawaa app'
  s.license        = 'UNLICENSED'
  s.author         = 'Etsawaa'
  s.homepage       = 'https://etsawaa.com'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'SWIFT_COMPILATION_MODE' => 'wholemodule' }
  s.source_files = '**/*.{h,m,swift}'
  # Notification sounds must lie in the app itself, not in a bundle.
  s.resources = ['etsawaa_ring.wav', 'etsawaa_notice.wav', 'etsawaa_quiet.wav']
end
