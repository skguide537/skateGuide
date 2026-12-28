'use client';

import { useDirection, useTranslation } from '@/i18n/LocaleProvider';
import { MapContainer, TileLayer, Marker, Popup, useMap, ZoomControl } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import { Map } from 'leaflet';
import { 
  Box, 
  Button,
  IconButton, 
  Tooltip, 
  Drawer,
  useMediaQuery,
  useTheme,
  Typography
} from '@mui/material';
import { 
  Layers, 
  Menu as MenuIcon, 
  MyLocation
} from '@mui/icons-material';
import SkateparkModal from '../modals/SkateparkModal';
import MapSidebar from './MapSidebar';
import RichPopup from './RichPopup';
import MapStyleController from './MapStyleController';
import { useEnhancedMap } from '@/hooks/useEnhancedMap';
import { MapService } from '@/services/map.service';
import { BaseSkatepark } from '@/types/skatepark';
import { MapService as MapServiceInstance } from '@/services/map.service';

interface MapProps {
  userLocation: [number, number] | null;
}

function MapView({ position }: { position: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);

  useEffect(() => {
    if (position) map.setView(position, map.getZoom());
  }, [map, position]);
  return null;
}

// Component to handle map style changes
function MapStyleControllerWrapper({ currentStyle, onStyleChange }: { 
  currentStyle: string; 
  onStyleChange: (style: string) => void 
}) {
  return <MapStyleController currentStyle={currentStyle} onStyleChange={onStyleChange} />;
}

export default function EnhancedMap({ userLocation }: MapProps) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  const {
    // State
    spots,
    filteredSpots,
    selectedSpot,
    isLoading,
    error,
    retry,
    currentMapStyle,
    filterState,
    
    // Computed values
    allSizes,
    allLevels,
    uniqueTags,
    hasActiveFilters,
    filterSummary,
    resultsSummary,
    
    // Actions
    handleStyleChange,
    handleViewDetails,
    handleSpotClick,
    handleCloseModal,
    
    // Filter actions
    updateSearchTerm,
    updateTypeFilter,
    updateSizeFilter,
    updateLevelFilter,
    updateTagFilter,
    updateDistanceFilterEnabled,
    updateDistanceFilter,
    updateRatingFilter,
    toggleFilters,
    toggleSidebar,
    clearAllFilters,
    
    // Map ref
    setMapRef
  } = useEnhancedMap(userLocation);
  const direction = useDirection();
  const t = useTranslation();

  // Set map ref when component mounts
  useEffect(() => {
    return () => setMapRef(null);
  }, [setMapRef]);


  
  if (error) {
    return (
      <Box sx={{ p: 2 }}>
        <div role="alert">{t('Error:')} {t(error)}</div>
        <Button onClick={retry} disabled={isLoading}>
          {isLoading ? t('Loading spots...') : t('Try again')}
        </Button>
      </Box>
    );
  }

  const mapCenter = MapService.getMapCenter(userLocation);
  const defaultZoom = MapService.getDefaultZoom();

  return (
    <Box sx={{ 
      display: 'flex', 
      height: '100%',
      position: 'relative',
      overflow: 'hidden',
      width: '100vw'
    }}>
      {/* Sidebar */}
      {!isMobile && <MapSidebar
        isMobile={isMobile}
        sidebarOpen={filterState.sidebarOpen}
        showFilters={filterState.showFilters}
        filters={filterState.filters}
        hasActiveFilters={hasActiveFilters}
        filterSummary={filterSummary}
        resultsSummary={resultsSummary}
        filteredSpots={filteredSpots}
        allSizes={allSizes}
        allLevels={allLevels}
        uniqueTags={uniqueTags}
        isLoading={isLoading}
        onClose={toggleSidebar}
        onToggleFilters={toggleFilters}
        onUpdateSearchTerm={updateSearchTerm}
        onUpdateTypeFilter={updateTypeFilter}
        onUpdateSizeFilter={updateSizeFilter}
        onUpdateLevelFilter={updateLevelFilter}
        onUpdateTagFilter={updateTagFilter}
        onUpdateDistanceFilterEnabled={updateDistanceFilterEnabled}
        onUpdateDistanceFilter={updateDistanceFilter}
        onUpdateRatingFilter={updateRatingFilter}
        onClearAllFilters={clearAllFilters}
        onSpotClick={handleSpotClick}
      />}

      {/* Map Container */}
      <Box sx={{ flexGrow: 1, position: 'relative', zIndex: 1 }}>
        <MapContainer
          center={mapCenter}
          zoom={defaultZoom}
          zoomControl={false}
          style={{ height: '100%', width: '100%' }}
          ref={setMapRef}
        >
          <ZoomControl
            position={direction === 'rtl' ? 'topright' : 'topleft'}
            zoomInTitle={t('Zoom in')}
            zoomOutTitle={t('Zoom out')}
          />
          {/* Map Style Controller */}
          <MapStyleControllerWrapper 
            currentStyle={currentMapStyle} 
            onStyleChange={handleStyleChange} 
          />

          {/* Tile Layer */}
          <TileLayer
            url={MapService.MAP_STYLES[currentMapStyle].url}
            attribution={MapService.MAP_STYLES[currentMapStyle].attribution}
          />

          <MapView position={userLocation} />

          {/* User Location Marker */}
          {userLocation && (
            <Marker
              position={userLocation}
              icon={MapService.getMyLocationIcon()}
            >
              <Popup>
                <Typography variant="body2">{t('Your Location')}</Typography>
              </Popup>
            </Marker>
          )}

          {/* Skatepark Markers */}
          {filteredSpots.map((spot) => {
            const [lng, lat] = spot.location.coordinates;
            const icon = MapService.createCustomIcon(spot.isPark, spot.size, spot.levels);
            
            return (
              <Marker
                key={JSON.stringify([spot._id, lat, lng, spot.title])}
                title={spot.title}
                position={[lat, lng]}
                icon={icon}
                eventHandlers={{
                  click: () => handleSpotClick(spot)
                }}
              >
                <Popup>
                  <RichPopup spot={spot} onViewDetails={handleViewDetails} />
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>

        {/* Map Controls */}
        <Box sx={{ 
          position: 'absolute', 
          top: 16, 
          insetInlineEnd: 16,
          display: 'flex', 
          flexDirection: 'column', 
          gap: 1,
          zIndex: 9999,
          pointerEvents: 'auto'
        }}>
          {/* Map Style Toggle */}
          <Tooltip title={t('Change Map Style')}>
            <IconButton
              onClick={() => {
                const styles = Object.keys(MapService.MAP_STYLES);
                const currentIndex = styles.indexOf(currentMapStyle);
                const nextIndex = (currentIndex + 1) % styles.length;
                handleStyleChange(styles[nextIndex]);
              }}
              sx={{
                backgroundColor: 'var(--color-surface-elevated)',
                color: 'var(--color-text-primary)',
                boxShadow: 'var(--shadow-lg)',
                border: '2px solid var(--color-border)',
                minWidth: 48,
                minHeight: 48,
                '&:hover': {
                  backgroundColor: 'var(--color-surface)',
                  transform: 'translateY(-1px)',
                  boxShadow: 'var(--shadow-xl)',
                }
              }}
            >
              <Layers />
            </IconButton>
          </Tooltip>

          {/* Sidebar Toggle */}
          <Tooltip title={t('Toggle Sidebar')}>
            <IconButton
              onClick={toggleSidebar}
              sx={{
                backgroundColor: 'var(--color-surface-elevated)',
                color: 'var(--color-text-primary)',
                boxShadow: 'var(--shadow-lg)',
                border: '2px solid var(--color-border)',
                minWidth: 48,
                minHeight: 48,
                '&:hover': {
                  backgroundColor: 'var(--color-surface)',
                  transform: 'translateY(-1px)',
                  boxShadow: 'var(--shadow-xl)',
                }
              }}
            >
              <MenuIcon />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {/* Skatepark Modal */}
      {selectedSpot && (
        <SkateparkModal
          open={!!selectedSpot}
          onClose={handleCloseModal}
          title={selectedSpot.title}
          description={selectedSpot.description || ''}
          tags={selectedSpot.tags}
          photoNames={selectedSpot.photoNames}
          coordinates={{
            lat: selectedSpot.location.coordinates[1],
            lng: selectedSpot.location.coordinates[0]
          }}
          isPark={selectedSpot.isPark}
          size={selectedSpot.size}
          levels={selectedSpot.levels}
          _id={selectedSpot._id}
          externalLinks={selectedSpot.externalLinks}
          avgRating={selectedSpot.avgRating}
          createdBy={typeof selectedSpot.createdBy === 'object' ? selectedSpot.createdBy : undefined}
        />
      )}

      {/* Mobile Sidebar Drawer */}
      {isMobile && (
        <Drawer
          anchor={direction === 'rtl' ? 'right' : 'left'}
          SlideProps={{ direction: direction === 'rtl' ? 'left' : 'right' }}
          open={filterState.sidebarOpen}
          onClose={toggleSidebar}
          sx={{
            '& .MuiDrawer-paper': {
              width: '100vw',
              height: '100vh',
              backgroundColor: 'var(--color-surface)',
            }
          }}
        >
          <MapSidebar
            isMobile={isMobile}
            sidebarOpen={filterState.sidebarOpen}
            showFilters={filterState.showFilters}
            filters={filterState.filters}
            hasActiveFilters={hasActiveFilters}
            filterSummary={filterSummary}
            resultsSummary={resultsSummary}
            filteredSpots={filteredSpots}
            allSizes={allSizes}
            allLevels={allLevels}
            uniqueTags={uniqueTags}
            isLoading={isLoading}
            onClose={toggleSidebar}
            onToggleFilters={toggleFilters}
            onUpdateSearchTerm={updateSearchTerm}
            onUpdateTypeFilter={updateTypeFilter}
            onUpdateSizeFilter={updateSizeFilter}
            onUpdateLevelFilter={updateLevelFilter}
            onUpdateTagFilter={updateTagFilter}
            onUpdateDistanceFilterEnabled={updateDistanceFilterEnabled}
            onUpdateDistanceFilter={updateDistanceFilter}
            onUpdateRatingFilter={updateRatingFilter}
            onClearAllFilters={clearAllFilters}
            onSpotClick={spot => {
              handleSpotClick(spot);
              toggleSidebar();
            }}
          />
        </Drawer>
      )}
    </Box>
  );
}
