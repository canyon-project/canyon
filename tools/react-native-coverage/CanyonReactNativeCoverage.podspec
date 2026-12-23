require 'json'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))
repository_url = package.fetch('repository').fetch('url').sub(/^git\+/, '')

Pod::Spec.new do |s|
  s.name = 'CanyonReactNativeCoverage'
  s.version = package.fetch('version')
  s.summary = 'React Native JavaScript coverage transport for iOS Simulator.'
  s.homepage = package.fetch('homepage')
  s.license = { :type => package.fetch('license'), :file => 'LICENSE' }
  s.author = 'Canyon Project'
  s.source = { :git => repository_url, :tag => "#{package.fetch('name')}@#{s.version}" }
  s.platform = :ios, '15.1'
  s.source_files = 'ios/**/*.{h,mm}'
  s.requires_arc = true

  install_modules_dependencies(s)
  s.pod_target_xcconfig = s.to_hash.fetch('pod_target_xcconfig', {}).merge(
    'CANYON_REACT_NATIVE_COVERAGE_ENABLED' => '0',
    'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) CANYON_REACT_NATIVE_COVERAGE=$(CANYON_REACT_NATIVE_COVERAGE_ENABLED)',
  )
end
